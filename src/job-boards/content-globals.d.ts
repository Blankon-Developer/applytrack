// Content scripts that run in the same page share these functions through globalThis.
// This file sits outside content/ because every script in content/ is built as a content script.
import type { JobPage } from "./capture.ts";

/** The posting an Indeed Smart Apply page is for, read from its initial data. */
export type IndeedSnapshot = {
  platform: "Indeed";
  jobTitle: string;
  companyName: string;
  location: string;
  jobUrl: string;
};

declare global {
  // Set by indeed-snapshot.ts, used by indeed-apply.ts.
  var applyTrackIndeedSnapshot: () => IndeedSnapshot | null;
  // Set by content.ts on JobStreet, used by jobstreet.ts.
  var applyTrackJobStreetFormDetails: () => JobPage;
}
