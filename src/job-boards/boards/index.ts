// Every supported job board (see JobBoard in job-board.ts). Reading application history lives in
// ../history/, since only the service worker needs it.
import { glints } from "./glints.ts";
import { indeed } from "./indeed.ts";
import { jobStreet } from "./jobstreet.ts";
import { kalibrr } from "./kalibrr.ts";
import { linkedIn } from "./linkedin.ts";

export const jobBoards = { Glints: glints, JobStreet: jobStreet, LinkedIn: linkedIn, Indeed: indeed, Kalibrr: kalibrr };
