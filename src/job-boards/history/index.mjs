// How the service worker reads each job board's application history:
//   read(tab, context)  reads the history from a signed-in tab of the board (or a background tab it opens)
//   rows(payload)       turns what was read into rows for applyPlatformRows
import { platformForUrl } from "../platforms.mjs";
import { glintsRows, readGlintsHistory } from "./glints.mjs";
import { indeedRows, readIndeedHistory } from "./indeed.mjs";
import { jobStreetRows, readJobStreetHistory } from "./jobstreet.mjs";
import { kalibrrRows, readKalibrrHistory } from "./kalibrr.mjs";
import { linkedInRows, readLinkedInHistory } from "./linkedin.mjs";

export const boardHistories = {
  Glints: {
    read: (_tab, { glintsKnownLocationIds } = {}) => readGlintsHistory(glintsKnownLocationIds),
    rows: glintsRows,
  },
  JobStreet: { read: readJobStreetHistory, rows: jobStreetRows },
  LinkedIn: { read: readLinkedInHistory, rows: linkedInRows },
  Indeed: { read: readIndeedHistory, rows: indeedRows },
  Kalibrr: { read: readKalibrrHistory, rows: kalibrrRows },
};

// Reads the history of the board shown in the tab. Fails when the tab moved to another site.
export async function readBoardHistory(tab, platform, context) {
  if (platformForUrl(tab.url) !== platform)
    throw new Error("The active tab changed. Open the job board and try again.");
  if (!Object.hasOwn(boardHistories, platform)) throw new Error("Open a supported job board.");
  return boardHistories[platform].read(tab, context);
}
