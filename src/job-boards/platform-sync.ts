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

const BEFORE_SUBMIT = ["SAVED", "CLICKED_APPLY"];

/** Whether this board is trusted to move the application from its current stage to the row's. */
function boardMayMoveStatus(existing: ApplicationRecord, row: SyncRow): boolean {
  // A click on Apply only matters for a job that was merely saved.
  if (row.status === "CLICKED_APPLY" && existing.status !== "SAVED") return false;
  // LinkedIn only reports saved/applied, so it never moves a later stage.
  if (row.platform === "LinkedIn" && !BEFORE_SUBMIT.includes(existing.status)) return false;
  // "Applied" from a board does not undo a later stage, unless Indeed explicitly reset the application.
  const indeedReset = row.platform === "Indeed" && row.explicitReset && row.observedAt;
  if (row.status === "APPLIED" && !baseline.has(existing.status) && !indeedReset) return false;
  // Kalibrr keeps showing old stages after an outcome; an outcome is final there.
  return !(row.platform === "Kalibrr" && terminal.has(existing.status));
}

/** Whether the row describes an older state than the vault already has. */
function isStale(existing: ApplicationRecord, row: SyncRow): boolean {
  if (!row.observedAt) return false;
  if (existing.platformObservedAt && row.observedAt <= existing.platformObservedAt) return true;
  // A reset older than the latest history entry no longer applies.
  return Boolean(row.explicitReset) && (existing.history.at(-1)?.changedAt ?? "") > row.observedAt;
}

/**
 * Whether a board row may replace the status the vault already has. The board is only
 * trusted to move an application forward from what the extension itself sets; a status
 * the user chose is kept and reported.
 */
function statusChange(existing: ApplicationRecord, row: SyncRow): "same" | "update" | "manual status retained" {
  if (existing.status === row.status) return "same";
  if (existing.statusManual) return "manual status retained";
  return boardMayMoveStatus(existing, row) && !isStale(existing, row) ? "update" : "same";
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

/** Copies details the board knows and the application lacks; never overwrites what the user entered. */
function fillMissingDetails(result: ApplicationRecord, row: SyncRow) {
  for (const field of ["jobUrl", "location", "companyLocation", "employmentType", "salary"] as const) {
    const value = row[field];
    if (!result[field] && value) result[field] = value;
  }
  // Replace an id that was only derived from the URL with the board's own id.
  const id = postingId(row.platform, row.jobUrl);
  if (row.externalId && (!result.externalId || result.externalId === id || result.externalId === "job-" + id)) {
    result.externalId = row.externalId;
  }
}

/** Closed and flag state always follow the board, which is the only source for them. */
function copyPostingState(result: ApplicationRecord, row: SyncRow) {
  if (typeof row.jobClosed === "boolean") result.jobClosed = row.jobClosed;
  if (row.jobClosed === false) result.jobClosedAt = undefined;
  if (row.jobClosed === true && date(row.jobClosedAt)) result.jobClosedAt = date(row.jobClosedAt);
  if (row.jobFlag !== undefined) result.jobFlag = row.jobFlag;
}

/**
 * LinkedIn reports when an application was sent. Use it when the vault's date is only a
 * placeholder: unknown, set before submitting, from an older import, or less exact.
 */
function copyLinkedInAppliedDate(result: ApplicationRecord, existing: ApplicationRecord, row: SyncRow) {
  if (row.platform !== "LinkedIn" || row.status !== "APPLIED" || !row.reportedAppliedAt) return;
  const placeholderDate =
    existing.appliedAtUnknown ||
    BEFORE_SUBMIT.includes(existing.status) ||
    (existing.source === "IMPORT" && existing.appliedAtApproximate === undefined) ||
    (existing.appliedAtApproximate === true && !row.appliedAtApproximate);
  if (!placeholderDate) return;
  result.appliedAt = row.reportedAppliedAt;
  result.appliedAtUnknown = false;
  result.appliedAtApproximate = row.appliedAtApproximate === true;
}

/** The application with everything but its status brought up to date; the same object if nothing changed. */
function enrich(existing: ApplicationRecord, row: SyncRow, now: string): ApplicationRecord {
  const result = { ...existing };
  fillMissingDetails(result, row);
  copyPostingState(result, row);
  copyLinkedInAppliedDate(result, existing, row);
  if (row.observedAt && (!result.platformObservedAt || row.observedAt > result.platformObservedAt)) {
    result.platformObservedAt = row.observedAt;
  }
  return JSON.stringify(result) === JSON.stringify(existing) ? existing : { ...result, updatedAt: now };
}

/** LinkedIn rows may carry no applied date; then the date is marked unknown instead of guessed. */
function linkedInDateFlags(row: SyncRow) {
  if (row.platform !== "LinkedIn" || row.status !== "APPLIED") return {};
  return row.reportedAppliedAt
    ? { appliedAtApproximate: row.appliedAtApproximate === true }
    : { appliedAtUnknown: true };
}

function newApplication(row: SyncRow, platform: string, trigger: Trigger, now: string): ApplicationRecord {
  return {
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
    ...linkedInDateFlags({ ...row, platform }),
    source: trigger === "sync" ? "IMPORT" : "EXTENSION",
    createdAt: now,
    jobClosedAt: date(row.jobClosedAt),
    lastStatusChangeAt: row.observedAt ?? row.appliedAt,
    platformObservedAt: row.observedAt,
    history: historyFor(row, undefined, now, trigger),
  };
}

/**
 * The status update for an existing application. When it is the first sign that a saved
 * job was actually submitted, the applied date moves to the board's date as well.
 */
function withNewStatus(
  next: ApplicationRecord,
  existing: ApplicationRecord,
  row: SyncRow,
  trigger: Trigger,
  now: string,
): ApplicationRecord {
  const firstSubmitted = BEFORE_SUBMIT.includes(existing.status) && !BEFORE_SUBMIT.includes(row.status);
  const linkedInWithoutDate = row.platform === "LinkedIn" && !row.reportedAppliedAt;
  return {
    ...next,
    status: row.status,
    updatedAt: now,
    history: historyFor(row, existing, now, trigger),
    lastStatusChangeAt: row.observedAt ?? now,
    ...(firstSubmitted && !linkedInWithoutDate ? { appliedAt: row.appliedAt } : {}),
    ...(firstSubmitted && linkedInWithoutDate ? { appliedAtUnknown: true } : {}),
  };
}

type Resolved = { row: SyncRow; matched?: ApplicationRecord } | { conflict: string } | { skip: true };

/**
 * Turns a board row into a clean SyncRow. Indeed's history can lack URLs, so its rows are
 * first matched to existing applications by posting id or by title and company.
 */
function resolveRow(data: VaultData, platform: string, input: SourceRow, trigger: Trigger, now: string): Resolved {
  const candidates = platform === "Indeed" && trigger !== "capture" ? resolveIndeed(data.applications, input) : [];
  if (candidates.length > 1) return { conflict: "Multiple applications match" };
  const matched = candidates[0];
  const filled = {
    ...input,
    jobTitle: input.jobTitle || matched?.jobTitle,
    companyName: input.companyName || matched?.companyName,
    jobUrl: input.jobUrl || matched?.jobUrl,
  };
  const row =
    cleanCandidate(platform, filled, now) ??
    (matched && !input.jobUrl ? ({ ...matched, ...input, platform, jobUrl: matched.jobUrl } as SyncRow) : null);
  return row ? { row, matched } : { skip: true };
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
    const resolved = resolveRow(data, platform, input, trigger, now);
    if ("conflict" in resolved) {
      summary.conflicts.push({ title: text(input.jobTitle) || "Indeed job", reason: resolved.conflict });
      continue;
    }
    if ("skip" in resolved) {
      summary.skipped++;
      continue;
    }
    const { row, matched } = resolved;
    const existing = matched ?? findDuplicate(data.applications, row);
    if (!existing) {
      // Some rows (e.g. Indeed status updates) may only update a known application.
      if (row.doNotCreate) summary.skipped++;
      else {
        data.applications.push(newApplication(row, platform, trigger, now));
        summary.created++;
      }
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
    if (decision === "manual status retained") summary.conflicts.push({ title: existing.jobTitle, reason: decision });
    const enriched = enrich(existing, row, now);
    const next = decision === "update" ? withNewStatus(enriched, existing, row, trigger, now) : enriched;
    if (next === existing) summary.unchanged++;
    else {
      data.applications[data.applications.indexOf(existing)] = next;
      summary.updated++;
    }
  }
  return summary;
}
