// Reading JobStreet application history from the signed-in Applied Jobs page.
import { normalizeAppliedJobNode } from "../parsers/index.ts";
import { timelineRows } from "./timeline-rows.mjs";

const jobStreetUrl = "https://id.jobstreet.com/id/my-activity/applied-jobs";

const jobStreetRequests = new Map();

// Reloads (or opens in a background tab) JobStreet's Applied Jobs page; its page script answers with
// the applied jobs through acceptJobStreetRows.
export async function readJobStreetHistory(tab) {
  const ownTab = !jobStreetApplied.test(tab.url);
  const appliedTab = ownTab ? await chrome.tabs.create({ active: false, windowId: tab.windowId }) : tab;
  if (jobStreetRequests.has(appliedTab.id)) throw new Error("JobStreet sync is already running.");
  let timer;
  try {
    const jobs = await new Promise((resolve, reject) => {
      jobStreetRequests.set(appliedTab.id, resolve);
      timer = setTimeout(
        () => reject(new Error("JobStreet did not return Applied Jobs. Sign in and try again.")),
        25_000,
      );
      const load = ownTab
        ? chrome.tabs.update(appliedTab.id, { url: jobStreetUrl })
        : chrome.tabs.reload(appliedTab.id);
      void load.catch(reject);
    });
    return { jobs };
  } finally {
    clearTimeout(timer);
    jobStreetRequests.delete(appliedTab.id);
    if (ownTab) await chrome.tabs.remove(appliedTab.id).catch(() => {});
  }
}

// Hands the applied jobs posted by the page script to the sync waiting for that tab.
export function acceptJobStreetRows(sender, jobs) {
  if (!jobStreetApplied.test(sender.url ?? "") || !Array.isArray(jobs)) return false;
  const done = jobStreetRequests.get(sender.tab.id);
  if (!done) return false;
  done(jobs.slice(0, 1000));
  return true;
}

const jobStreetApplied = /^https:\/\/id\.jobstreet\.com\/(?:id\/)?my-activity\/applied-jobs\/?(?:[?#]|$)/;

// Turns the applied jobs into sync rows. Jobs applied for on the employer's own site are left out.
export function jobStreetRows(payload) {
  return timelineRows(
    "JobStreet",
    payload.jobs
      .filter((row) => row?.isExternal === false)
      .map(normalizeAppliedJobNode)
      .filter(Boolean),
  );
}
