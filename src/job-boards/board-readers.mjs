import { readGlintsHistory } from "./history/glints.mjs";
import { readLinkedInHistory } from "./history/linkedin.mjs";
import { readKalibrrHistory } from "./history/kalibrr.mjs";
import { readJobStreetHistory } from "./history/jobstreet.mjs";
import { indeedMyJobs, platformForUrl } from "./platforms.mjs";

const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function readIndeedSnapshot(tabId) {
  const snapshot = await chrome.tabs
    .sendMessage(tabId, { type: "APPLYTRACK_READ_INDEED_STATUSES" }, { frameId: 0 })
    .catch(() => null);
  if (snapshot?.jobs?.length || snapshot?.listRead) {
    return { jobs: snapshot.jobs, skipped: snapshot.unknownStatuses ?? 0 };
  }
}

async function readIndeed(tab) {
  const isMyJobs = indeedMyJobs.test(tab.url);
  if (isMyJobs) {
    const snapshot = await readIndeedSnapshot(tab.id);
    if (snapshot) return snapshot;
  }

  const path = isMyJobs ? new URL(tab.url).pathname : "/applied";
  const myJobs = await chrome.tabs.create({
    active: false,
    windowId: tab.windowId,
    url: "https://myjobs.indeed.com" + path,
  });
  try {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const current = await chrome.tabs.get(myJobs.id);
      if (indeedMyJobs.test(current.url)) {
        const snapshot = await readIndeedSnapshot(myJobs.id);
        if (snapshot) return snapshot;
      } else if (current.status === "complete" && current.url && current.url !== "about:blank") {
        throw new Error("Indeed redirected away from My Jobs. Sign in to Indeed and try again.");
      }
      await delay(500);
    }
    throw new Error("Indeed My Jobs did not load the application list. Try syncing again.");
  } finally {
    await chrome.tabs.remove(myJobs.id).catch(() => {});
  }
}

export async function fetchBoardRows(tab, platform, glintsKnownLocationIds) {
  if (platformForUrl(tab.url) !== platform)
    throw new Error("The active tab changed. Open the job board and try again.");
  switch (platform) {
    case "Glints":
      return readGlintsHistory(glintsKnownLocationIds);
    case "JobStreet":
      return readJobStreetHistory(tab);
    case "LinkedIn":
      return readLinkedInHistory(tab);
    case "Indeed":
      return readIndeed(tab);
    case "Kalibrr":
      return readKalibrrHistory(tab);
    default:
      throw new Error("Open a supported job board.");
  }
}
