// Saving applications read from job boards, after filling gaps from details seen on posting pages.
import { decryptVault } from "../vault/crypto.ts";
import type { Bytes, SealedData } from "../vault/crypto.ts";
import type { VaultRecord } from "../vault/storage.ts";
import type { VaultData } from "../applications/types.ts";
import type { SyncSummary, Trigger } from "../job-boards/platform-sync.ts";
import type { RawObject, SourceRow } from "../job-boards/row-values.ts";
import { applyPlatformRows } from "../job-boards/platform-sync.ts";
import { jobStreetSalaryLabel } from "../job-boards/history/jobstreet-posting.ts";
import { postingId } from "../job-boards/platforms.ts";
import { INDEED_DETAILS, saveData } from "./vault-session.ts";

/** Details a posting page shows that a captured or synced row may lack. */
export type JobDetails = { employmentType?: string; salary?: string; location?: string };

// Indeed posting details seen in this session, keyed by job key. Stored encrypted with the session key.
export async function readIndeedDetails(key: Bytes): Promise<Record<string, JobDetails>> {
  const cached = (await chrome.storage.session.get(INDEED_DETAILS))[INDEED_DETAILS] as SealedData | undefined;
  return cached ? decryptVault<Record<string, JobDetails>>(key, cached) : {};
}

// Fills empty employment type, salary and location from details found elsewhere; never overwrites.
export function fillMissingJobDetails<T extends Record<string, unknown>>(row: T, match: JobDetails | undefined): T {
  if (!match) return row;
  return {
    ...row,
    employmentType: row.employmentType || match.employmentType,
    salary: row.salary || match.salary,
    location: row.location || match.location,
  } as T;
}

// Merges rows from a job board into the vault data and saves it when something changed.
export async function savePlatformRows(
  { record, key, data }: { record: VaultRecord; key: Bytes; data: VaultData },
  platform: string,
  payload: unknown,
  trigger: Trigger,
): Promise<SyncSummary> {
  // A capture sends one row; a sync or a status message sends { jobs: [...] }.
  let rows = payload as SourceRow & { jobs: RawObject[] };
  if (platform === "Indeed") {
    const details = await readIndeedDetails(key);
    rows =
      trigger === "capture"
        ? fillMissingJobDetails(rows, details[postingId("Indeed", rows?.jobUrl as string)])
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
