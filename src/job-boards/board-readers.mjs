import { readGlintsHistory } from "./history/glints.mjs";
import { readLinkedInHistory } from "./history/linkedin.mjs";
import { readKalibrrHistory } from "./history/kalibrr.mjs";
import { readJobStreetHistory } from "./history/jobstreet.mjs";
import { readIndeedHistory } from "./history/indeed.mjs";
import { platformForUrl } from "./platforms.mjs";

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
      return readIndeedHistory(tab);
    case "Kalibrr":
      return readKalibrrHistory(tab);
    default:
      throw new Error("Open a supported job board.");
  }
}
