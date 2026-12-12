// Syncing application history from a job board tab, and retrying a sync that could not read the board.
import { readVault } from "../vault/storage.mjs";
import { loadIndeedPostingDetails } from "../job-boards/history/indeed-posting.mjs";
import { enrichJobStreetRows } from "../job-boards/history/jobstreet-posting.mjs";
import { readBoardHistory } from "../job-boards/history/index.mjs";
import {
  boards,
  hasAccess,
  linkedInStage,
  platformForUrl,
  postingId,
  reconcileScripts,
} from "../job-boards/platforms.mjs";
import { activeSession, openData, serialize } from "./vault-session.mjs";
import { fillMissingJobDetails, readIndeedDetails, savePlatformRows } from "./platform-rows.mjs";

const boardSyncs = new Map();
const pendingSyncKey = (platform) => "pending-sync:" + platform;

// Storage keys of every queued sync, for clearing them when the vault is reset.
export const pendingSyncKeys = () => Object.keys(boards).map(pendingSyncKey);

// Drops queued syncs for boards the user no longer gives access to.
export async function forgetRevokedSyncs() {
  for (const platform of Object.keys(boards)) {
    if (!(await hasAccess(platform))) await chrome.storage.session.remove(pendingSyncKey(platform));
  }
}

// Syncs a job board's application history. A second request for the same board joins the running sync.
export function syncBoard(input) {
  if (boardSyncs.has(input.platform)) return boardSyncs.get(input.platform);
  const operation = runBoardSync(input).finally(() => boardSyncs.delete(input.platform));
  boardSyncs.set(input.platform, operation);
  return operation;
}

// Reads the board, fills in posting details, and saves the rows if the same session is still unlocked.
// When reading fails and retryOnVisit is set, the sync is queued until the user opens the board again.
async function runBoardSync({ tabId, platform, retryOnVisit }) {
  const start = await serialize(activeSession);
  if (!start) throw new Error("Unlock ApplyTrack to sync a job board.");
  if (!Number.isInteger(tabId) || !(await hasAccess(platform)))
    throw new Error("Grant access to this job board first.");
  await reconcileScripts();
  const tab = await chrome.tabs.get(tabId);
  if (platformForUrl(tab.url) !== platform)
    throw new Error("The active tab changed. Open the job board and try again.");
  const glintsKnownLocationIds = platform === "Glints" ? await knownGlintsLocations(start) : undefined;
  let rows;
  try {
    rows = await readBoardHistory(tab, platform, { glintsKnownLocationIds });
  } catch (error) {
    if (!retryOnVisit || !(await hasAccess(platform)) || !(await queueRetry(start, tab, platform))) throw error;
    return { pending: true, reason: error.message };
  }
  let detailsUnavailable = 0;
  if (platform === "JobStreet" && rows.jobs.length) {
    const applications = await inSameSession(
      start,
      async () => (await openData(await readVault())).data.applications,
      platform,
    );
    rows = { ...rows, jobs: await enrichJobStreetRows(rows.jobs, applications) };
  }
  if (platform === "Indeed" && rows.jobs.length) {
    ({ rows, detailsUnavailable } = await fillIndeedDetails(start, tab, rows));
  }
  return inSameSession(
    start,
    async () => {
      const record = await readVault();
      const { key, data } = await openData(record);
      const summary = await savePlatformRows({ record, key, data }, platform, rows, "sync");
      await chrome.storage.session.remove(pendingSyncKey(platform));
      return { ...summary, skipped: summary.skipped + (rows.skipped ?? 0), detailsUnavailable };
    },
    platform,
  );
}

// Runs a task in the vault queue, but only while the session that started the sync is still unlocked
// and, when a board is given, while the user still grants access to it.
function inSameSession(start, task, board) {
  return serialize(async () => {
    if ((await activeSession())?.id !== start.id || (board && !(await hasAccess(board)))) {
      throw new Error(
        board
          ? "ApplyTrack locked or access changed during sync. Try again."
          : "ApplyTrack locked during sync. Try again.",
      );
    }
    return task();
  });
}

// Glints postings whose location is already saved, so the reader can skip looking them up again.
function knownGlintsLocations(start) {
  return inSameSession(start, async () => {
    const { data } = await openData(await readVault());
    return data.applications
      .filter((application) => application.platform === "Glints" && application.location)
      .map((application) => postingId("Glints", application.jobUrl))
      .filter(Boolean);
  });
}

// Remembers a failed sync so it runs again when the user opens the board. False when the session changed.
function queueRetry(start, tab, platform) {
  return serialize(async () => {
    if ((await activeSession())?.id !== start.id) return false;
    await chrome.storage.session.set({ [pendingSyncKey(platform)]: { stage: linkedInStage(tab.url) ?? null } });
    return true;
  });
}

// Indeed's history lacks salary, employment type and sometimes location, so those are read from the postings
// that neither the saved application nor the cached details already cover.
async function fillIndeedDetails(start, tab, rows) {
  const pending = await inSameSession(start, async () => {
    const { key, data } = await openData(await readVault());
    return indeedPostingsToLoad(rows.jobs, data.applications, await readIndeedDetails(key));
  });
  const details = await loadIndeedPostingDetails(pending, tab.windowId);
  return {
    detailsUnavailable: new Set(pending.map(({ jobKey }) => jobKey)).size - details.size,
    rows: {
      ...rows,
      jobs: rows.jobs.map((row) => fillMissingJobDetails(row, details.get(row?.jobKey?.toLowerCase()))),
    },
  };
}

function indeedPostingsToLoad(jobs, applications, cached) {
  const existing = new Map(
    applications
      .filter((row) => row.platform === "Indeed")
      .map((row) => [postingId("Indeed", row.jobUrl) || row.externalId, row]),
  );
  return jobs.flatMap((row) => {
    const id = row?.jobKey?.toLowerCase();
    if (!id) return [];
    const saved = existing.get(id);
    const details = fillMissingJobDetails(row, cached[id]);
    const needsLocation = !(saved?.location || details.location);
    return (saved?.employmentType || details.employmentType) && (saved?.salary || details.salary) && !needsLocation
      ? []
      : [{ jobKey: id, jobUrl: row.jobUrl, needsLocation }];
  });
}

// Runs a queued sync once its board is the active, loaded tab.
export async function retryBoardSync(tab) {
  const platform = platformForUrl(tab?.url);
  if (!tab?.active || tab.status !== "complete" || !platform || boardSyncs.has(platform)) return;
  const key = pendingSyncKey(platform);
  const pending = (await chrome.storage.session.get(key))[key];
  if (!pending || (pending.stage && linkedInStage(tab.url) !== pending.stage)) return;
  await syncBoard({ tabId: tab.id, platform });
}

export function retryActiveBoard() {
  void chrome.tabs
    .query({ active: true, lastFocusedWindow: true })
    .then(([tab]) => retryBoardSync(tab))
    .catch(() => {});
}
