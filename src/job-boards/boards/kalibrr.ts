import { contentScript, type JobBoard } from "./job-board.ts";

const origins = ["https://*.kalibrr.com/*", "https://*.kalibrr.id/*"];

export const kalibrr = {
  name: "Kalibrr",
  origins,
  // Postings live at /c/<company>/jobs/<id>/<slug>.
  postingId: (url: URL) => url.pathname.match(/\/jobs\/(\d{1,24})(?:\/|$)/)?.[1] ?? "",
  contentScripts: [
    contentScript("kalibrr", origins, ["adapters/content.js"], "ISOLATED", "document_idle"),
    contentScript("kalibrr-page", origins, ["adapters/kalibrr-page.js"], "MAIN"),
  ],
} satisfies JobBoard;
