// Syncing application history from a job board tab, and retrying a sync that could not read the board.
import { readVault } from "../vault/storage.ts";
import { loadIndeedPostingDetails } from "../job-boards/history/indeed-posting.ts";
import { enrichJobStreetRows } from "../job-boards/history/jobstreet-posting.ts";
import { readBoardHistory } from "../job-boards/history/index.ts";
import {
  boards,
  hasAccess,
  linkedInStage,
  platformForUrl,
  postingId,
  reconcileScripts,
} from "../job-boards/platforms.ts";
import { activeSession, openData, serialize } from "./vault-session.ts";
import type { VaultSession } from "./vault-session.ts";
import { fillMissingJobDetails, readIndeedDetails, savePlatformRows } from "./platform-rows.ts";
import type { JobDetails } from "./platform-rows.ts";
import type { ApplicationRecord } from "../applications/types.ts";
import type { SyncSummary } from "../job-boards/platform-sync.ts";
import type { RawObject } from "../job-boards/row-values.ts";
import type { IndeedPostingJob } from "../job-boards/history/indeed-posting.ts";

/** A sync request from the sync page, or a queued sync being retried. */
export type SyncInput = { tabId?: number; platform: string; retryOnVisit?: boolean };
export type SyncResult = (SyncSummary & { detailsUnavailable: number }) | { pending: true; reason: string };
// What a board's reader returned. JobStreet and Indeed return { jobs }; every board may count skipped rows.
type HistoryRows = { jobs: RawObject[]; skipped?: number };
type PendingSync = { stage: string | null };

const boardSyncs = new Map<string, Promise<SyncResult>>();
const pendingSyncKey = (platform: string) => "pending-sync:" + platform;

// Storage keys of every queued sync, for clearing them when the vault is reset.
export const pendingSyncKeys = (): string[] => Object.keys(boards).map(pendingSyncKey);

// Drops queued syncs for boards the user no longer gives access to.
export async function forgetRevokedSyncs(): Promise<void> {
  for (const platform of Object.keys(boards)) {
    if (!(await hasAccess(platform))) await chrome.storage.session.remove(pendingSyncKey(platform));
  }
}

// Syncs a job board's application history. A second request for the same board joins the running sync.
export function syncBoard(input: SyncInput): Promise<SyncResult> {
  const running = boardSyncs.get(input.platform);
  if (running) return running;
  const operation = runBoardSync(input).finally(() => boardSyncs.delete(input.platform));
  boardSyncs.set(input.platform, operation);
  return operation;
}

// Reads the board, fills in posting details, and saves the rows if the same session is still unlocked.
// When reading fails and retryOnVisit is set, the sync is queued until the user opens the board again.
async function runBoardSync({ tabId, platform, retryOnVisit }: SyncInput): Promise<SyncResult> {
  const start = await serialize(activeSession);
  if (!start) throw new Error("Unlock ApplyTrack to sync a job board.");
  if (tabId === undefined || !Number.isInteger(tabId) || !(await hasAccess(platform)))
    throw new Error("Grant access to this job board first.");
  await reconcileScripts();
  const tab = await chrome.tabs.get(tabId);
  if (platformForUrl(tab.url) !== platform)
    throw new Error("The active tab changed. Open the job board and try again.");
  const glintsKnownLocationIds = platform === "Glints" ? await knownGlintsLocations(start) : undefined;
  let rows: HistoryRows;
  try {
    rows = (await readBoardHistory(tab, platform, { glintsKnownLocationIds })) as HistoryRows;
  } catch (error) {
    if (!retryOnVisit || !(await hasAccess(platform)) || !(await queueRetry(start, tab, platform))) throw error;
    return { pending: true, reason: (error as Error).message };
  }
  let detailsUnavailable = 0;
  if (platform === "JobStreet" && rows.jobs.length) {
    const applications = await inSameSession(
      start,
      async () => (await openData(await readVault())).data.applications,
      platform,
    );
    rows = { ...rows, jobs: (await enrichJobStreetRows(rows.jobs, applications)) as RawObject[] };
  }
  if (platform === "Indeed" && rows.jobs.length) {
    ({ rows, detailsUnavailable } = await fillIndeedDetails(start, tab, rows));
  }
  return inSameSession(
    start,
    async () => {
      const { record, key, data } = await openData(await readVault());
      const summary = await savePlatformRows({ record, key, data }, platform, rows, "sync");
      await chrome.storage.session.remove(pendingSyncKey(platform));
      return { ...summary, skipped: summary.skipped + (rows.skipped ?? 0), detailsUnavailable };
    },
    platform,
  );
}

// Runs a task in the vault queue, but only while the session that started the sync is still unlocked
// and, when a board is given, while the user still grants access to it.
function inSameSession<T>(start: VaultSession, task: () => Promise<T>, board?: string): Promise<T> {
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
function knownGlintsLocations(start: VaultSession): Promise<string[]> {
  return inSameSession(start, async () => {
    const { data } = await openData(await readVault());
    return data.applications
      .filter((application) => application.platform === "Glints" && application.location)
      .map((application) => postingId("Glints", application.jobUrl))
      .filter(Boolean);
  });
}

// Remembers a failed sync so it runs again when the user opens the board. False when the session changed.
function queueRetry(start: VaultSession, tab: chrome.tabs.Tab, platform: string): Promise<boolean> {
  return serialize(async () => {
    if ((await activeSession())?.id !== start.id) return false;
    const pending: PendingSync = { stage: linkedInStage(tab.url) ?? null };
    await chrome.storage.session.set({ [pendingSyncKey(platform)]: pending });
    return true;
  });
}

// Indeed's history lacks salary, employment type and sometimes location, so those are read from the postings
// that neither the saved application nor the cached details already cover.
async function fillIndeedDetails(
  start: VaultSession,
  tab: chrome.tabs.Tab,
  rows: HistoryRows,
): Promise<{ rows: HistoryRows; detailsUnavailable: number }> {
  const pending = await inSameSession(start, async () => {
    const { key, data } = await openData(await readVault());
    return indeedPostingsToLoad(rows.jobs, data.applications, await readIndeedDetails(key));
  });
  const details = await loadIndeedPostingDetails(pending, tab.windowId);
  return {
    detailsUnavailable: new Set(pending.map(({ jobKey }) => jobKey)).size - details.size,
    rows: {
      ...rows,
      jobs: rows.jobs.map((row) => fillMissingJobDetails(row, details.get(jobKeyOf(row)))),
    },
  };
}

// The lower-case Indeed job key of a history row, or "" when it has none.
const jobKeyOf = (row: RawObject | undefined): string => (row?.jobKey as string | undefined)?.toLowerCase() ?? "";

function indeedPostingsToLoad(
  jobs: RawObject[],
  applications: ApplicationRecord[],
  cached: Record<string, JobDetails>,
): IndeedPostingJob[] {
  const existing = new Map(
    applications
      .filter((row) => row.platform === "Indeed")
      .map((row) => [postingId("Indeed", row.jobUrl) || row.externalId, row]),
  );
  return jobs.flatMap((row) => {
    const id = jobKeyOf(row);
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
export async function retryBoardSync(tab: chrome.tabs.Tab | undefined): Promise<void> {
  const platform = platformForUrl(tab?.url);
  if (!tab?.active || tab.status !== "complete" || !platform || boardSyncs.has(platform)) return;
  const key = pendingSyncKey(platform);
  const pending = (await chrome.storage.session.get(key))[key] as PendingSync | undefined;
  if (!pending || (pending.stage && linkedInStage(tab.url) !== pending.stage)) return;
  await syncBoard({ tabId: tab.id, platform });
}

export function retryActiveBoard(): void {
  void chrome.tabs
    .query({ active: true, lastFocusedWindow: true })
    .then(([tab]) => retryBoardSync(tab))
    .catch(() => {});
}
