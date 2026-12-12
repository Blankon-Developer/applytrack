// Every supported job board. Each definition holds what the UI, worker and content scripts share:
//   name            shown in the UI and stored on applications
//   origins         host permissions the user grants (must match optional_host_permissions in the manifest)
//   postingId(url)  the posting's id in a job URL of this board, or ""
//   contentScripts  scripts registered while access is granted
// Reading application history lives in ../history/, since only the service worker needs it.
import { glints } from "./glints.mjs";
import { indeed } from "./indeed.mjs";
import { jobStreet } from "./jobstreet.mjs";
import { kalibrr } from "./kalibrr.mjs";
import { linkedIn } from "./linkedin.mjs";

export const jobBoards = { Glints: glints, JobStreet: jobStreet, LinkedIn: linkedIn, Indeed: indeed, Kalibrr: kalibrr };
