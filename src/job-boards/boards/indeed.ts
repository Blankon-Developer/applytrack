import { contentScript, type JobBoard } from "./job-board.ts";

const origins = ["https://*.indeed.com/*"];
const postingPages = ["https://id.indeed.com/*", "https://www.indeed.com/*"];
const myJobs = ["https://myjobs.indeed.com/*"];

// My Jobs lists, where the statuses of applications are shown.
export const indeedMyJobs = /^https:\/\/myjobs\.indeed\.com\/(?:applied|interviews|archived)\/?(?:[?#]|$)/;

export const indeed = {
  name: "Indeed",
  origins,
  // Posting URLs carry the 16-hex-digit job key as ?jk= (or ?vjk= in search results).
  postingId: (url: URL) => {
    const key = url.searchParams.get("jk") ?? url.searchParams.get("vjk") ?? "";
    return /^[a-f0-9]{16}$/i.test(key) ? key.toLowerCase() : "";
  },
  contentScripts: [
    contentScript("indeed-details", postingPages, ["adapters/indeed-details.js"], "MAIN"),
    contentScript("indeed-details-bridge", postingPages, ["adapters/indeed-details-bridge.js"]),
    contentScript(
      "indeed",
      ["https://smartapply.indeed.com/*"],
      ["adapters/indeed-snapshot.js", "adapters/indeed-apply.js"],
      "ISOLATED",
      "document_idle",
    ),
    contentScript("indeed-myjobs", myJobs, ["adapters/indeed-myjobs.js"]),
    contentScript("indeed-myjobs-page", myJobs, ["adapters/indeed-myjobs-page.js"], "MAIN"),
  ],
} satisfies JobBoard;
