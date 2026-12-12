// Saving applications read from job boards, after filling gaps from details seen on posting pages.
import { decryptVault } from "../vault/crypto.mjs";
import { applyPlatformRows } from "../job-boards/platform-sync.mjs";
import { jobStreetSalaryLabel } from "../job-boards/history/jobstreet-posting.mjs";
import { postingId } from "../job-boards/platforms.mjs";
import { INDEED_DETAILS, saveData } from "./vault-session.mjs";

// Indeed posting details seen in this session, keyed by job key. Stored encrypted with the session key.
export async function readIndeedDetails(key) {
  const cached = (await chrome.storage.session.get(INDEED_DETAILS))[INDEED_DETAILS];
  return cached ? decryptVault(key, cached) : {};
}

// Fills empty employment type, salary and location from details found elsewhere; never overwrites.
export function fillMissingJobDetails(row, match) {
  return match
    ? {
        ...row,
        employmentType: row.employmentType || match.employmentType,
        salary: row.salary || match.salary,
        location: row.location || match.location,
      }
    : row;
}

// Merges rows from a job board into the vault data and saves it when something changed.
export async function savePlatformRows({ record, key, data }, platform, rows, trigger) {
  if (platform === "Indeed") {
    const details = await readIndeedDetails(key);
    rows =
      trigger === "capture"
        ? fillMissingJobDetails(rows, details[postingId("Indeed", rows?.jobUrl)])
        : {
            ...rows,
            jobs: rows.jobs.map((row) =>
              fillMissingJobDetails(row, details[typeof row?.jobKey === "string" ? row.jobKey.toLowerCase() : ""]),
            ),
          };
  } else if (platform === "JobStreet" && trigger === "capture") {
    rows = { ...rows, salary: jobStreetSalaryLabel(rows.salary) };
  }
  const summary = applyPlatformRows(data, platform, rows, trigger);
  if (summary.created || summary.updated) {
    await saveData(record, key, data);
  }
  return summary;
}
