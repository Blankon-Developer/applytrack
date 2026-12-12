import { findDuplicate, statuses } from "../applications/model.ts";
import { platformForUrl, postingId } from "./platforms.ts";
import { date, text } from "./row-values.ts";
import { boardHistories } from "./history/index.ts";
import type { SourceRow } from "./row-values.ts";
import type { PlatformName } from "./parsers/platform.ts";
import type { ApplicationStatus } from "../applications/status.ts";
import type { ApplicationRecord, StatusChange, VaultData } from "../applications/types.ts";

/** What started the save: a history sync, an auto-capture on a board page, or "Capture this job". */
export type Trigger = "sync" | "auto" | "capture";
type TimelineEvent = Omit<StatusChange, "id" | "oldStatus">;

/** A row after cleanCandidate accepted it: the fields applyPlatformRows reads. */
type SyncRow = {
  platform: string;
  jobUrl: string;
  jobTitle: string;
  companyName: string;
  status: ApplicationStatus;
  location: string;
  companyLocation: string;
  employmentType: string;
  salary: string;
  externalId?: string;
  jobFlag?: string;
  appliedAt: string;
  observedAt?: string;
  reportedAppliedAt?: string;
  appliedAtApproximate?: boolean;
  explicitReset?: boolean;
  doNotCreate?: boolean;
  jobClosed?: unknown;
  jobClosedAt?: unknown;
  timeline?: TimelineEvent[];
};

export type SyncSummary = {
  created: number;
  updated: number;
  unchanged: number;
  conflicts: { title: string; reason: string }[];
  skipped: number;
};

const baseline = new Set(["SAVED", "CLICKED_APPLY", "APPLIED"]);
const terminal = new Set(["OFFER", "ACCEPTED", "REJECTED", "WITHDRAWN"]);

function cleanCandidate(platform: string, row: SourceRow, now: string): SyncRow | undefined {
  const jobUrl = text(row?.jobUrl, 2000);
  if (platformForUrl(jobUrl) !== platform) return undefined;
  const url = new URL(jobUrl);
  if (url.username || url.password) return undefined;
  const id = postingId(platform, jobUrl);
  if (!id || !Object.hasOwn(statuses, row.status as string)) return undefined;
  const jobTitle = text(row.jobTitle);
  const companyName = text(row.companyName);
  if (!jobTitle || !companyName) return undefined;
  const employmentType = text(row.employmentType, 100);
  return {
    ...row,
    jobTitle,
    companyName,
    platform,
    jobUrl: url.href,
    externalId: text(row.externalId) || id,
    location: text(row.location),
    companyLocation: text(row.companyLocation),
    employmentType: platform === "Glints" && /^contractor$/i.test(employmentType) ? "Contract" : employmentType,
    salary: text(row.salary, 100),
    jobFlag: row.jobFlag === undefined ? undefined : text(row.jobFlag),
    appliedAt: date(row.appliedAt) ?? now,
    observedAt: date(row.observedAt),
    reportedAppliedAt: date(row.appliedAt),
  } as SyncRow;
}

export function sourceRows(platform: string, payload: unknown, trigger: Trigger): SourceRow[] {
  if (trigger === "capture") {
    return [
      {
        ...(payload as SourceRow),
        status:
          platform === "LinkedIn" && (payload as SourceRow | undefined)?.clickedApply === true
            ? "CLICKED_APPLY"
            : "APPLIED",
        timeline: undefined,
        observedAt: undefined,
        explicitReset: false,
        jobClosed: undefined,
        jobFlag: undefined,
        externalId: undefined,
      },
    ];
  }
  if (!Object.hasOwn(boardHistories, platform)) return [];
  // Each board's rows() takes the payload its own reader returned.
  const rows = boardHistories[platform as PlatformName].rows as (payload: unknown) => SourceRow[];
  return rows(payload);
}

function resolveIndeed(applications: ApplicationRecord[], row: SourceRow): ApplicationRecord[] {
  const normalized = (value: unknown) => text(value).toLowerCase().replace(/\s+/g, " ");
  const matches = applications.filter(
    (app) =>
      app.platform === "Indeed" &&
      (row.externalId
        ? row.externalId === postingId("Indeed", app.jobUrl) || row.externalId === app.externalId
        : false),
  );
  if (matches.length) return matches;
  if (!normalized(row.jobTitle) || !normalized(row.companyName)) return [];
  return applications.filter(
    (app) =>
      app.platform === "Indeed" &&
      (!row.externalId || !app.jobUrl) &&
      normalized(app.jobTitle) === normalized(row.jobTitle) &&
      normalized(app.companyName) === normalized(row.companyName),
  );
}

function statusChange(existing: ApplicationRecord, row: SyncRow): "same" | "update" | "manual status retained" {
  if (existing.status === row.status) return "same";
  if (existing.statusManual) return "manual status retained";
  if (row.status === "CLICKED_APPLY" && existing.status !== "SAVED") return "same";
  if (row.platform === "LinkedIn" && !["SAVED", "CLICKED_APPLY"].includes(existing.status)) return "same";
  if (
    row.status === "APPLIED" &&
    !baseline.has(existing.status) &&
    !(row.platform === "Indeed" && row.explicitReset && row.observedAt)
  )
    return "same";
  if (row.platform === "Kalibrr" && terminal.has(existing.status)) return "same";
  if (existing.platformObservedAt && row.observedAt && row.observedAt <= existing.platformObservedAt) return "same";
  if (row.explicitReset && row.observedAt && (existing.history.at(-1)?.changedAt ?? "") > row.observedAt) return "same";
  return "update";
}

function historyFor(
  row: SyncRow,
  existing: ApplicationRecord | undefined,
  now: string,
  trigger: Trigger,
): StatusChange[] {
  const history = existing?.history.slice() ?? [];
  let previous: ApplicationStatus | null = existing?.status ?? null;
  const events = row.timeline?.length
    ? row.timeline.filter(({ changedAt }) => !existing?.platformObservedAt || changedAt > existing.platformObservedAt)
    : [];
  for (const event of events) {
    if (previous === event.newStatus) continue;
    history.push({ id: crypto.randomUUID(), oldStatus: previous, ...event });
    previous = event.newStatus;
  }
  if (previous !== row.status)
    history.push({
      id: crypto.randomUUID(),
      oldStatus: previous,
      newStatus: row.status,
      changedAt: row.observedAt ?? (existing ? now : row.appliedAt),
      note: trigger === "sync" ? "Synced from " + row.platform : "Captured from " + row.platform,
    });
  return history;
}

function enrich(existing: ApplicationRecord, row: SyncRow, now: string): ApplicationRecord {
  const result = { ...existing };
  for (const field of ["jobUrl", "location", "companyLocation", "employmentType", "salary"] as const) {
    const value = row[field];
    if (!result[field] && value) result[field] = value;
  }
  const id = postingId(row.platform, row.jobUrl);
  if (row.externalId && (!result.externalId || result.externalId === id || result.externalId === "job-" + id)) {
    result.externalId = row.externalId;
  }
  if (typeof row.jobClosed === "boolean") result.jobClosed = row.jobClosed;
  if (row.jobClosed === false) result.jobClosedAt = undefined;
  if (row.jobClosed === true && date(row.jobClosedAt)) result.jobClosedAt = date(row.jobClosedAt);
  if (row.jobFlag !== undefined) result.jobFlag = row.jobFlag;
  const needsLinkedInDate =
    existing.appliedAtUnknown ||
    ["SAVED", "CLICKED_APPLY"].includes(existing.status) ||
    (existing.source === "IMPORT" && existing.appliedAtApproximate === undefined) ||
    (existing.appliedAtApproximate === true && !row.appliedAtApproximate);
  if (row.platform === "LinkedIn" && row.status === "APPLIED" && row.reportedAppliedAt && needsLinkedInDate) {
    result.appliedAt = row.reportedAppliedAt;
    result.appliedAtUnknown = false;
    result.appliedAtApproximate = row.appliedAtApproximate === true;
  }
  if (row.observedAt && (!result.platformObservedAt || row.observedAt > result.platformObservedAt)) {
    result.platformObservedAt = row.observedAt;
  }
  return JSON.stringify(result) === JSON.stringify(existing) ? existing : { ...result, updatedAt: now };
}

export function applyPlatformRows(
  data: VaultData,
  platform: string,
  raw: unknown,
  trigger: Trigger = "sync",
  now = new Date().toISOString(),
): SyncSummary {
  const summary: SyncSummary = { created: 0, updated: 0, unchanged: 0, conflicts: [], skipped: 0 };
  for (const input of sourceRows(platform, raw, trigger).slice(0, 1000)) {
    const candidates = platform === "Indeed" && trigger !== "capture" ? resolveIndeed(data.applications, input) : [];
    if (candidates.length > 1) {
      summary.conflicts.push({ title: text(input.jobTitle) || "Indeed job", reason: "Multiple applications match" });
      continue;
    }
    const matched = candidates[0];
    const row: SyncRow | null =
      cleanCandidate(
        platform,
        {
          ...input,
          jobTitle: input.jobTitle || matched?.jobTitle,
          companyName: input.companyName || matched?.companyName,
          jobUrl: input.jobUrl || matched?.jobUrl,
        },
        now,
      ) ?? (matched && !input.jobUrl ? ({ ...matched, ...input, platform, jobUrl: matched.jobUrl } as SyncRow) : null);
    if (!row) {
      summary.skipped++;
      continue;
    }
    const existing = matched ?? findDuplicate(data.applications, row);
    if (!existing) {
      if (row.doNotCreate) {
        summary.skipped++;
        continue;
      }
      data.applications.push({
        id: crypto.randomUUID(),
        platform,
        jobUrl: row.jobUrl,
        jobTitle: row.jobTitle,
        companyName: row.companyName,
        location: row.location,
        salary: row.salary,
        employmentType: row.employmentType,
        ...(row.companyLocation ? { companyLocation: row.companyLocation } : {}),
        externalId: row.externalId,
        notes: "",
        archived: false,
        jobClosed: row.jobClosed === true,
        jobFlag: row.jobFlag ?? "",
        appliedAt: row.appliedAt,
        updatedAt: now,
        status: row.status,
        statusManual: false,
        ...(platform === "LinkedIn" && row.status === "APPLIED" && !row.reportedAppliedAt
          ? { appliedAtUnknown: true }
          : {}),
        ...(platform === "LinkedIn" && row.status === "APPLIED" && row.reportedAppliedAt
          ? { appliedAtApproximate: row.appliedAtApproximate === true }
          : {}),
        source: trigger === "sync" ? "IMPORT" : "EXTENSION",
        createdAt: now,
        jobClosedAt: date(row.jobClosedAt),
        lastStatusChangeAt: row.observedAt ?? row.appliedAt,
        platformObservedAt: row.observedAt,
        history: historyFor(row, undefined, now, trigger),
      });
      summary.created++;
      continue;
    }
    if (existing.platform !== platform) {
      summary.conflicts.push({
        title: existing.jobTitle,
        reason: "URL belongs to an application on a different platform",
      });
      continue;
    }
    const decision = statusChange(existing, row);
    if (decision === "manual status retained") {
      summary.conflicts.push({ title: existing.jobTitle, reason: decision });
    }
    let next = enrich(existing, row, now);
    if (decision === "update") {
      const recentlySubmitted =
        ["SAVED", "CLICKED_APPLY"].includes(existing.status) && !["SAVED", "CLICKED_APPLY"].includes(row.status);
      next = {
        ...next,
        status: row.status,
        updatedAt: now,
        history: historyFor(row, existing, now, trigger),
        lastStatusChangeAt: row.observedAt ?? now,
        ...(recentlySubmitted && (row.platform !== "LinkedIn" || row.reportedAppliedAt)
          ? { appliedAt: row.appliedAt }
          : {}),
        ...(recentlySubmitted && row.platform === "LinkedIn" && !row.reportedAppliedAt
          ? { appliedAtUnknown: true }
          : {}),
      };
    }
    if (next === existing) summary.unchanged++;
    else {
      data.applications[data.applications.indexOf(existing)] = next;
      summary.updated++;
    }
  }
  return summary;
}
