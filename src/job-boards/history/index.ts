// How the service worker reads each job board's application history:
//   read(tab, context)  reads the history from a signed-in tab of the board (or a background tab it opens)
//   rows(payload)       turns what was read into rows for applyPlatformRows
import { platformForUrl } from "../platforms.ts";
import type { PlatformName } from "../parsers/platform.ts";
import type { SourceRow } from "../row-values.ts";
import { glintsRows, readGlintsHistory } from "./glints.ts";
import { indeedRows, readIndeedHistory } from "./indeed.ts";
import { jobStreetRows, readJobStreetHistory } from "./jobstreet.ts";
import { kalibrrRows, readKalibrrHistory } from "./kalibrr.ts";
import { linkedInRows, readLinkedInHistory } from "./linkedin.ts";

/** What a sync already knows, so a reader can skip work. */
export type HistoryContext = { glintsKnownLocationIds?: string[] };

type BoardHistory = {
  read: (tab: chrome.tabs.Tab, context?: HistoryContext) => Promise<unknown>;
  // Each board takes the payload its own read returns.
  rows: (payload: never) => SourceRow[];
};

export const boardHistories = {
  Glints: {
    read: (_tab: chrome.tabs.Tab, { glintsKnownLocationIds }: HistoryContext = {}) =>
      readGlintsHistory(glintsKnownLocationIds),
    rows: glintsRows,
  },
  JobStreet: { read: readJobStreetHistory, rows: jobStreetRows },
  LinkedIn: { read: readLinkedInHistory, rows: linkedInRows },
  Indeed: { read: readIndeedHistory, rows: indeedRows },
  Kalibrr: { read: readKalibrrHistory, rows: kalibrrRows },
} satisfies Record<PlatformName, BoardHistory>;

// Reads the history of the board shown in the tab. Fails when the tab moved to another site.
export async function readBoardHistory(
  tab: chrome.tabs.Tab,
  platform: string,
  context?: HistoryContext,
): Promise<unknown> {
  if (platformForUrl(tab.url) !== platform)
    throw new Error("The active tab changed. Open the job board and try again.");
  if (!Object.hasOwn(boardHistories, platform)) throw new Error("Open a supported job board.");
  return (boardHistories[platform as PlatformName] as BoardHistory).read(tab, context);
}
