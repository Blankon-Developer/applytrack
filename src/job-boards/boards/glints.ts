import { contentScript, type JobBoard } from "./job-board.ts";

const origins = ["https://*.glints.com/*"];

export const glints = {
  name: "Glints",
  origins,
  // Posting URLs end with the job's UUID.
  postingId: (url: URL) =>
    url.pathname.match(/\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})(?:\/|$)/i)?.[1]?.toLowerCase() ?? "",
  contentScripts: [
    contentScript("glints", origins, ["adapters/content.js"], "ISOLATED", "document_idle"),
    contentScript("glints-page", origins, ["adapters/glints-page.js"], "MAIN"),
  ],
} satisfies JobBoard;
