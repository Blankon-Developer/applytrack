import { contentScript, type JobBoard } from "./job-board.ts";

const origins = ["https://*.linkedin.com/*"];

export const linkedIn = {
  name: "LinkedIn",
  origins,
  // A posting page (/jobs/view/<slug>-<id>) or a search result selected with ?currentJobId=<id>.
  postingId: (url: URL) => {
    const selected = url.searchParams.get("currentJobId") ?? "";
    return (
      url.pathname.match(/^\/jobs\/view\/(?:[^/]+-)?(\d{1,24})\/?$/i)?.[1] ??
      (/^\d{1,24}$/.test(selected) ? selected : "")
    );
  },
  contentScripts: [contentScript("linkedin", origins, ["adapters/content.js"], "ISOLATED", "document_idle")],
} satisfies JobBoard;
