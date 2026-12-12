// Reading JobStreet application history from the signed-in Applied Jobs page.
import { normalizeAppliedJobNode } from "../parsers/index.ts";
import type { PlatformApplicationCandidate } from "../parsers/platform.ts";
import type { RawObject, SourceRow } from "../row-values.ts";
import { timelineRows } from "./timeline-rows.ts";

const jobStreetUrl = "https://id.jobstreet.com/id/my-activity/applied-jobs";

// Syncs waiting for the Applied Jobs page script, by tab id.
const jobStreetRequests = new Map<number, (jobs: unknown[]) => void>();

// Reloads (or opens in a background tab) JobStreet's Applied Jobs page; its page script answers with
// the applied jobs through acceptJobStreetRows.
export async function readJobStreetHistory(tab: chrome.tabs.Tab): Promise<{ jobs: unknown[] }> {
  const ownTab = !jobStreetApplied.test(tab.url ?? "");
  const appliedTab = ownTab ? await chrome.tabs.create({ active: false, windowId: tab.windowId }) : tab;
  const tabId = appliedTab.id!;
  if (jobStreetRequests.has(tabId)) throw new Error("JobStreet sync is already running.");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const jobs = await new Promise<unknown[]>((resolve, reject) => {
      jobStreetRequests.set(tabId, resolve);
      timer = setTimeout(
        () => reject(new Error("JobStreet did not return Applied Jobs. Sign in and try again.")),
        25_000,
      );
      const load = ownTab ? chrome.tabs.update(tabId, { url: jobStreetUrl }) : chrome.tabs.reload(tabId);
      void load.catch(reject);
    });
    return { jobs };
  } finally {
    clearTimeout(timer);
    jobStreetRequests.delete(tabId);
    if (ownTab) await chrome.tabs.remove(tabId).catch(() => {});
  }
}

// Hands the applied jobs posted by the page script to the sync waiting for that tab.
export function acceptJobStreetRows(sender: chrome.runtime.MessageSender, jobs: unknown): boolean {
  if (!jobStreetApplied.test(sender.url ?? "") || !Array.isArray(jobs)) return false;
  const done = jobStreetRequests.get(sender.tab!.id!);
  if (!done) return false;
  done(jobs.slice(0, 1000));
  return true;
}

const jobStreetApplied = /^https:\/\/id\.jobstreet\.com\/(?:id\/)?my-activity\/applied-jobs\/?(?:[?#]|$)/;

// Turns the applied jobs into sync rows. Jobs applied for on the employer's own site are left out.
export function jobStreetRows(payload: { jobs: unknown[] }): SourceRow[] {
  return timelineRows(
    "JobStreet",
    payload.jobs
      .filter((row) => (row as RawObject | null)?.isExternal === false)
      .map((row) => normalizeAppliedJobNode(row as Parameters<typeof normalizeAppliedJobNode>[0]))
      .filter((row): row is PlatformApplicationCandidate => Boolean(row)),
  );
}
