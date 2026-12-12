import { contentScript } from "./content-script.mjs";

const origins = ["https://id.jobstreet.com/*"];

export const jobStreet = {
  name: "JobStreet",
  origins,
  // Postings live at /job/<id> (also under a language prefix such as /id/job/<id>).
  postingId: (url) => url.pathname.match(/\/job\/(\d+)(?:\/|$)/)?.[1] ?? "",
  contentScripts: [
    contentScript("jobstreet", origins, ["adapters/content.js", "adapters/jobstreet.js"]),
    contentScript("jobstreet-page", origins, ["adapters/jobstreet-page.js"], "MAIN"),
  ],
};
