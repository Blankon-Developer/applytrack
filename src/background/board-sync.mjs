// Syncing application history from a job board tab, and retrying a sync that could not read the board.
import { readVault } from "../vault/storage.mjs";
import { loadIndeedPostingDetails } from "../job-boards/indeed-posting.mjs";
import { enrichJobStreetRows } from "../job-boards/jobstreet-posting.mjs";
import { fetchBoardRows } from "../job-boards/board-readers.mjs";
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
  const pendingKey = pendingSyncKey(platform);
  const glintsKnownLocationIds =
    platform === "Glints"
      ? await serialize(async () => {
          if ((await activeSession())?.id !== start.id) throw new Error("ApplyTrack locked during sync. Try again.");
          const { data } = await openData(await readVault());
          return data.applications
            .filter((application) => application.platform === "Glints" && application.location)
            .map((application) => postingId("Glints", application.jobUrl))
            .filter(Boolean);
        })
      : undefined;
  let rows;
  try {
    rows = await fetchBoardRows(tab, platform, glintsKnownLocationIds);
  } catch (error) {
    if (!retryOnVisit || !(await hasAccess(platform))) throw error;
    const queued = await serialize(async () => {
      if ((await activeSession())?.id !== start.id) return false;
      await chrome.storage.session.set({ [pendingKey]: { stage: linkedInStage(tab.url) ?? null } });
      return true;
    });
    if (!queued) throw error;
    return { pending: true, reason: error.message };
  }
  let detailsUnavailable = 0;
  if (platform === "JobStreet" && rows.jobs.length) {
    const applications = await serialize(async () => {
      if ((await activeSession())?.id !== start.id || !(await hasAccess(platform))) {
        throw new Error("ApplyTrack locked or access changed during sync. Try again.");
      }
      return (await openData(await readVault())).data.applications;
    });
    rows = { ...rows, jobs: await enrichJobStreetRows(rows.jobs, applications) };
  }
  if (platform === "Indeed" && rows.jobs.length) {
    const pending = await serialize(async () => {
      if ((await activeSession())?.id !== start.id) {
        throw new Error("ApplyTrack locked during sync. Try again.");
      }
      const { key, data } = await openData(await readVault());
      const cached = await readIndeedDetails(key);
      const existing = new Map(
        data.applications
          .filter((row) => row.platform === "Indeed")
          .map((row) => [postingId("Indeed", row.jobUrl) || row.externalId, row]),
      );
      return rows.jobs.flatMap((row) => {
        const id = row?.jobKey?.toLowerCase();
        if (!id) return [];
        const saved = existing.get(id);
        const details = fillMissingJobDetails(row, cached[id]);
        const needsLocation = !(saved?.location || details.location);
        return (saved?.employmentType || details.employmentType) && (saved?.salary || details.salary) && !needsLocation
          ? []
          : [{ jobKey: id, jobUrl: row.jobUrl, needsLocation }];
      });
    });
    const details = await loadIndeedPostingDetails(pending, tab.windowId);
    detailsUnavailable = new Set(pending.map(({ jobKey }) => jobKey)).size - details.size;
    rows = {
      ...rows,
      jobs: rows.jobs.map((row) => fillMissingJobDetails(row, details.get(row?.jobKey?.toLowerCase()))),
    };
  }
  return serialize(async () => {
    const current = await activeSession();
    if (!current || current.id !== start.id || !(await hasAccess(platform))) {
      throw new Error("ApplyTrack locked or access changed during sync. Try again.");
    }
    const record = await readVault();
    const { key, data } = await openData(record);
    const summary = await savePlatformRows({ record, key, data }, platform, rows, "sync");
    await chrome.storage.session.remove(pendingKey);
    return { ...summary, skipped: summary.skipped + (rows.skipped ?? 0), detailsUnavailable };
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
