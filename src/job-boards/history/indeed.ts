// Reading Indeed application history from the signed-in My Jobs pages.
import { indeedMyJobs } from "../boards/indeed.ts";
import { date, text, type RawObject, type SourceRow } from "../row-values.ts";

/** What the My Jobs content script reports. */
type MyJobsSnapshot = { jobs?: RawObject[]; listRead?: boolean; unknownStatuses?: number };
export type IndeedHistory = { jobs: RawObject[]; skipped: number };

const delay = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

// Asks the My Jobs content script in the tab for the statuses it read, once the list has loaded.
async function readIndeedSnapshot(tabId: number): Promise<IndeedHistory | undefined> {
  const snapshot: MyJobsSnapshot | null = await chrome.tabs
    .sendMessage(tabId, { type: "APPLYTRACK_READ_INDEED_STATUSES" }, { frameId: 0 })
    .catch(() => null);
  if (snapshot?.jobs?.length || snapshot?.listRead) {
    return { jobs: snapshot.jobs as RawObject[], skipped: snapshot.unknownStatuses ?? 0 };
  }
}

// Reads the statuses shown on Indeed's My Jobs, from the given tab when it shows My Jobs and otherwise
// from a background tab.
export async function readIndeedHistory(tab: chrome.tabs.Tab): Promise<IndeedHistory> {
  const isMyJobs = indeedMyJobs.test(tab.url ?? "");
  if (isMyJobs) {
    const snapshot = await readIndeedSnapshot(tab.id!);
    if (snapshot) return snapshot;
  }

  const path = isMyJobs ? new URL(tab.url!).pathname : "/applied";
  const myJobs = await chrome.tabs.create({
    active: false,
    windowId: tab.windowId,
    url: "https://myjobs.indeed.com" + path,
  });
  const myJobsId = myJobs.id!;
  try {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const current = await chrome.tabs.get(myJobsId);
      if (indeedMyJobs.test(current.url ?? "")) {
        const snapshot = await readIndeedSnapshot(myJobsId);
        if (snapshot) return snapshot;
      } else if (current.status === "complete" && current.url && current.url !== "about:blank") {
        throw new Error("Indeed redirected away from My Jobs. Sign in to Indeed and try again.");
      }
      await delay(500);
    }
    throw new Error("Indeed My Jobs did not load the application list. Try syncing again.");
  } finally {
    await chrome.tabs.remove(myJobsId).catch(() => {});
  }
}

// My Jobs already reports ApplyTrack statuses; only these are accepted.
const indeedStatuses = new Set<unknown>(["APPLIED", "INTERVIEW", "OFFER", "ACCEPTED", "REJECTED", "WITHDRAWN"]);

// Turns the My Jobs statuses into sync rows. They only update applications that already exist, unless the
// page asked to import a missing one.
export function indeedRows(payload: { jobs: RawObject[] }): SourceRow[] {
  return payload.jobs.flatMap((job) => {
    if (!indeedStatuses.has(job?.status)) return [];
    const jobKey = typeof job.jobKey === "string" ? job.jobKey : "";
    const id = /^[a-f0-9]{16}$/i.test(jobKey) ? jobKey.toLowerCase() : "";
    if (!id && (!text(job.jobTitle) || !text(job.companyName))) return [];
    return [
      {
        jobTitle: job.jobTitle,
        companyName: job.companyName,
        location: job.location,
        appliedAt: job.appliedAt,
        employmentType: job.employmentType,
        salary: job.salary,
        jobClosed: typeof job.jobClosed === "boolean" ? job.jobClosed : undefined,
        status: job.status as string,
        explicitReset: job.explicitReset === true,
        observedAt: date(job.confirmedAt),
        externalId: id,
        jobUrl: id ? "https://www.indeed.com/viewjob?jk=" + id : "",
        doNotCreate: job.importMissing !== true || !id,
      },
    ];
  });
}
