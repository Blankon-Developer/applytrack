import { boards, postingId } from "../job-boards/platforms.ts";
import { AUTO_STATUS_TARGETS, type ApplicationStatus } from "./status.ts";
import type { ApplicationRecord, ReminderRecord, SavedReport, StatusChange, VaultData } from "./types.ts";

/** Untrusted input: a request from a page, an imported file or a spreadsheet row. */
type Input = Record<string, unknown>;

/** The fields of an application that are validated from input; id, history and updatedAt are kept apart. */
type ApplicationDetails = Omit<ApplicationRecord, "id" | "history" | "updatedAt">;

// Status names in sentence case, as written into history notes. The UI shows STATUS_LABEL from status.ts.
export const statuses: Record<ApplicationStatus, string> = {
  SAVED: "Saved",
  CLICKED_APPLY: "Clicked Apply",
  APPLIED: "Applied",
  HR_SCREENING: "HR screening",
  INTERVIEW: "Interview",
  TECHNICAL_TEST: "Technical test",
  USER_INTERVIEW: "User interview",
  OFFER: "Offer",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  NO_INFO: "No info",
};

export const lockDurations = [5, 15, 30, 60, null];

export function emptyData(): VaultData {
  return { version: 1, applications: [], reminders: [], settings: { lockMinutes: 15, notifications: false } };
}

function field(value: unknown, length: number, required = false): string {
  if (value == null && !required) return "";
  if (typeof value !== "string" || value.length > length || (required && !value.trim())) {
    throw new Error("Check the form for missing or oversized values.");
  }
  return value.trim();
}

function timestamp(value: unknown): string {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) throw new Error("Enter a valid date.");
  return new Date(value).toISOString();
}

export function safeUrl(value: unknown): string {
  if (!value) return "";
  try {
    const url = new URL(value as string);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error();
    return url.href;
  } catch {
    throw new Error("Enter a valid HTTP or HTTPS job URL.");
  }
}

function canonicalUrl(value: string | undefined): string {
  if (!value) return "";
  const url = new URL(value);
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|ref$|refid$|trk$|trackingid$|fbclid$)/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.href.replace(/\/$/, "");
}

function status(value: unknown): ApplicationStatus {
  if (typeof value !== "string" || !Object.hasOwn(statuses, value)) throw new Error("Invalid application status.");
  return value as ApplicationStatus;
}

function identity(value: unknown): string {
  return field(value, 100, true);
}

// A value from a fixed list, or the fallback.
function oneOf<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

const optionalTimestamp = (value: unknown) => (value ? timestamp(value) : undefined);

function application(input: Input, legacy = false): ApplicationDetails {
  let jobUrl: string;
  try {
    jobUrl = safeUrl(field(input.jobUrl, 2000));
  } catch (error) {
    if (!legacy) throw error;
    jobUrl = "";
  }
  return {
    jobTitle: field(input.jobTitle, 200, true),
    companyName: field(input.companyName, 200, true),
    platform: field(input.platform, 100, true),
    location: field(input.location, 200),
    companyLocation: field(input.companyLocation, 200),
    jobUrl,
    employmentType: field(input.employmentType, 100),
    salary: field(input.salary, 100),
    notes: field(input.notes, 5000),
    externalId: field(input.externalId, 200),
    jobClosed: input.jobClosed === true,
    jobFlag: field(input.jobFlag, 200),
    source: oneOf(input.source, ["MANUAL", "IMPORT", "EXTENSION"], "MANUAL"),
    createdAt: optionalTimestamp(input.createdAt),
    jobClosedAt: optionalTimestamp(input.jobClosedAt),
    lastFollowUpAt: optionalTimestamp(input.lastFollowUpAt),
    lastStatusChangeAt: optionalTimestamp(input.lastStatusChangeAt),
    statusManual: input.statusManual === true || (legacy && input.source === "MANUAL"),
    platformObservedAt: optionalTimestamp(input.platformObservedAt),
    archived: input.archived === true,
    appliedAt: timestamp(input.appliedAt),
    appliedAtUnknown: input.appliedAtUnknown === true,
    appliedAtApproximate: typeof input.appliedAtApproximate === "boolean" ? input.appliedAtApproximate : undefined,
    status: status(input.status),
  };
}

/** What identifies an application when looking for a duplicate. */
type Identity = Pick<ApplicationRecord, "jobUrl" | "platform"> & { id?: string; externalId?: string };

// An existing application for the same job: same canonical URL, same posting, or same id on the board.
export function findDuplicate(apps: ApplicationRecord[], entry: Identity): ApplicationRecord | undefined {
  const canonical = canonicalUrl(entry.jobUrl);
  const posting = postingId(entry.platform, entry.jobUrl);
  return apps.find(
    (app) =>
      app.id !== entry.id &&
      ((canonical && canonical === canonicalUrl(app.jobUrl)) ||
        (posting && entry.platform === app.platform && posting === postingId(app.platform, app.jobUrl)) ||
        (entry.externalId &&
          app.externalId === entry.externalId &&
          app.platform.toLowerCase() === entry.platform.toLowerCase())),
  );
}

/**
 * The application fields read from one spreadsheet row. Only these columns are taken; a row
 * without a date gets today's date marked as unknown.
 */
function excelRowInput(row: Input, now: string): Input {
  return {
    jobTitle: row.jobTitle,
    companyName: row.companyName,
    platform: row.platform,
    location: row.location,
    companyLocation: row.companyLocation,
    jobUrl: row.jobUrl,
    employmentType: row.employmentType,
    salary: row.salary,
    notes: row.notes,
    status: row.status ?? "APPLIED",
    appliedAt: row.appliedAt || now,
    appliedAtUnknown: !row.appliedAt,
    appliedAtApproximate: row.appliedAt ? row.appliedAtApproximate === true : undefined,
    archived: row.archived,
    jobClosed: row.jobClosed,
    jobFlag: row.jobFlag,
    source: "IMPORT",
    createdAt: now,
    lastStatusChangeAt: now,
  };
}

/**
 * Remembers which jobs a spreadsheet import has already seen: by id, canonical URL or posting
 * id, and, for rows without a URL, by title, company, platform and date.
 */
function importedJobs(existing: ApplicationRecord[]) {
  const identityKeys = (entry: Identity) => {
    const url = canonicalUrl(entry.jobUrl);
    const posting = postingId(entry.platform, entry.jobUrl);
    const keys = [];
    if (entry.id) keys.push("id:" + entry.id);
    if (url) keys.push("url:" + url);
    if (posting) keys.push("posting:" + entry.platform + ":" + posting);
    return keys;
  };
  const withoutUrlKey = (entry: ApplicationDetails) =>
    JSON.stringify([
      entry.jobTitle.toLowerCase(),
      entry.companyName.toLowerCase(),
      entry.platform.toLowerCase(),
      entry.appliedAtUnknown ? "" : entry.appliedAt,
    ]);
  const known = new Set(existing.flatMap(identityKeys));
  const withoutUrl = new Set(existing.filter((entry) => !entry.jobUrl).map(withoutUrlKey));

  /** Records the entry and reports whether it was new. Rows with their own id skip the no-URL check. */
  return function add(entry: ApplicationDetails & { id: string }, hasOwnId: boolean): boolean {
    const keys = identityKeys(entry);
    const fingerprint = !entry.jobUrl && withoutUrlKey(entry);
    if (keys.some((key) => known.has(key)) || (!hasOwnId && fingerprint && withoutUrl.has(fingerprint))) return false;
    for (const key of keys) known.add(key);
    if (fingerprint) withoutUrl.add(fingerprint);
    return true;
  };
}

export function importExcelApplications(data: VaultData, rows: unknown, now = new Date().toISOString()) {
  if (!Array.isArray(rows) || rows.length > 20000) throw new Error("Choose a workbook with up to 20,000 applications.");
  const addIfNew = importedJobs(data.applications);
  const applications: ApplicationRecord[] = [];

  for (const [index, value] of rows.entries()) {
    const row = value as Input | null;
    try {
      if (!row || typeof row !== "object") throw new Error("Invalid application.");
      const id = field(row.id, 100);
      const entry = { ...application(excelRowInput(row, now)), id: id || crypto.randomUUID() };
      if (!addIfNew(entry, Boolean(id))) continue;
      const imported: StatusChange = {
        id: crypto.randomUUID(),
        oldStatus: null,
        newStatus: entry.status,
        changedAt: now,
        note: "Imported from Excel",
      };
      applications.push({ ...entry, updatedAt: now, history: [imported] });
    } catch (error) {
      // Report the spreadsheet's own row number (row 1 is the header).
      const number = Number.isInteger(row?.rowNumber) ? row!.rowNumber : index + 2;
      throw new Error("Row " + number + ": " + (error as Error).message);
    }
  }
  return { applications, added: applications.length, duplicates: rows.length - applications.length };
}

/** Statuses the extension sets on its own before or when an application is submitted. */
const BEFORE_SUBMIT: ApplicationStatus[] = ["SAVED", "CLICKED_APPLY"];
const SET_BY_EXTENSION: ApplicationStatus[] = [...BEFORE_SUBMIT, "APPLIED"];

/**
 * Whether this save is the user choosing a status by hand. Board sync keeps a manual status
 * instead of overwriting it. Moving from saved or clicked to applied is what capture does on
 * submit, so it does not count.
 */
function isManualStatusChange(current: ApplicationRecord | undefined, next: ApplicationStatus): boolean {
  if (!current) return !SET_BY_EXTENSION.includes(next);
  if (current.status === next) return false;
  return !(BEFORE_SUBMIT.includes(current.status) && next === "APPLIED");
}

/**
 * The status history with one more entry when the status changed (or the application is new).
 * The note is only read, and validated, when an entry is added.
 */
function nextHistory(
  current: ApplicationRecord | undefined,
  next: ApplicationStatus,
  note: unknown,
  now: string,
): StatusChange[] {
  const history = current?.history.slice() ?? [];
  if (current?.status !== next) {
    history.push({
      id: crypto.randomUUID(),
      oldStatus: current?.status ?? null,
      newStatus: next,
      changedAt: now,
      note: field(note, 500),
    });
  }
  return history;
}

/**
 * Applied-date flags after an edit. An unknown or approximate date (from import or sync) stays
 * that way until the user enters a different date, which is then taken as exact.
 */
function appliedDateFlags(current: ApplicationRecord | undefined, input: Input, entry: ApplicationDetails) {
  const dateEdited = Boolean(current && input.appliedAt && entry.appliedAt !== current.appliedAt);
  return {
    appliedAtUnknown: current?.appliedAtUnknown === true && (!input.appliedAt || entry.appliedAt === current.appliedAt),
    appliedAtApproximate: dateEdited ? false : entry.appliedAtApproximate,
  };
}

export function saveApplication(data: VaultData, input: Input): { id: string } | { duplicate: string } {
  const current = data.applications.find((entry) => entry.id === input.id);
  if (input.id && !current) throw new Error("This application no longer exists.");
  const entry = { ...application({ ...current, ...input }), id: current?.id ?? crypto.randomUUID() };
  const duplicate = findDuplicate(data.applications, entry);
  if (duplicate) return { duplicate: duplicate.id };

  const now = new Date().toISOString();
  const statusChanged = current?.status !== entry.status;
  const result: ApplicationRecord = {
    ...entry,
    ...appliedDateFlags(current, input, entry),
    statusManual: entry.statusManual || isManualStatusChange(current, entry.status),
    history: nextHistory(current, entry.status, input.statusNote, now),
    updatedAt: now,
    createdAt: entry.createdAt ?? now,
    lastStatusChangeAt: statusChanged ? now : entry.lastStatusChangeAt,
  };
  if (current) data.applications[data.applications.indexOf(current)] = result;
  else data.applications.push(result);
  return { id: result.id };
}

export function saveReminder(data: VaultData, input: Input): void {
  const applicationId = identity(input.applicationId);
  if (!data.applications.some(({ id }) => id === applicationId)) throw new Error("This application no longer exists.");
  data.reminders.push({
    id: crypto.randomUUID(),
    applicationId,
    dueAt: timestamp(input.dueAt),
    message: field(input.message, 500, true),
    done: false,
    status: "PENDING",
    type: oneOf(input.type, ["FOLLOW_UP", "INTERVIEW_PREP", "CUSTOM"], "CUSTOM"),
    createdAt: new Date().toISOString(),
  });
}

function unique(items: { id: string }[]): void {
  if (new Set(items.map(({ id }) => id)).size !== items.length)
    throw new Error("The file contains repeated identifiers.");
}

/** Settings from a dataset; anything missing or out of range falls back to the default. */
function validateSettings(settings: Input | undefined): VaultData["settings"] {
  const lockMinutes = settings?.lockMinutes as number | null;
  const autoRejectDays = settings?.autoRejectDays;
  return {
    lockMinutes: lockDurations.includes(lockMinutes) ? lockMinutes : 15,
    notifications: settings?.notifications === true,
    autoRejectDays:
      typeof autoRejectDays === "number" &&
      Number.isInteger(autoRejectDays) &&
      autoRejectDays >= 1 &&
      autoRejectDays <= 365
        ? autoRejectDays
        : null,
    autoStatusTarget: oneOf(settings?.autoStatusTarget, AUTO_STATUS_TARGETS, "NO_INFO"),
    lastBackupAt: typeof settings?.lastBackupAt === "string" ? timestamp(settings.lastBackupAt) : undefined,
    autoCapture: Object.fromEntries(
      Object.entries(settings?.autoCapture ?? {}).filter(
        ([platform, enabled]) => Object.hasOwn(boards, platform) && enabled === true,
      ),
    ),
  };
}

// Checks a whole dataset (an imported backup, or the vault itself) and returns a clean copy.
// legacy reads the dataset format of earlier releases.
export function validateData(input: unknown, legacy = false): VaultData {
  const value = input as
    | { version?: unknown; applications: Input[]; reminders: Input[]; latestReport?: Input; settings?: Input }
    | null
    | undefined;
  if (
    value?.version !== 1 ||
    !Array.isArray(value.applications) ||
    !Array.isArray(value.reminders) ||
    value.applications.length > 20000 ||
    value.reminders.length > 50000
  ) {
    throw new Error("This file does not contain a supported ApplyTrack dataset.");
  }
  const applications = value.applications.map((row): ApplicationRecord => {
    const history = (legacy ? row.statusHistory : row.history) as Input[];
    if (!Array.isArray(history) || history.length > 10000) throw new Error("Invalid status history.");
    const entries = history.map((item) => ({
      id: identity(item.id),
      oldStatus: item.oldStatus == null ? null : status(item.oldStatus),
      newStatus: status(item.newStatus),
      changedAt: timestamp(item.changedAt),
      note: field(item.note, 5000),
    }));
    unique(entries);
    return { ...application(row, legacy), id: identity(row.id), history: entries, updatedAt: timestamp(row.updatedAt) };
  });
  const appIds = new Set(applications.map(({ id }) => id));
  const reminders = value.reminders.map((item): ReminderRecord => {
    const applicationId = identity(item.applicationId);
    if (!appIds.has(applicationId)) throw new Error("The file contains a reminder without an application.");
    return {
      id: identity(item.id),
      applicationId,
      dueAt: timestamp(item.dueAt),
      message: field(item.message, 500, true),
      done: legacy ? item.status !== "PENDING" : item.done === true,
      status: oneOf(item.status, ["DONE", "DISMISSED", "PENDING"] as const, item.done ? "DONE" : "PENDING"),
      type: oneOf(item.type, ["FOLLOW_UP", "INTERVIEW_PREP", "CUSTOM"], "FOLLOW_UP"),
      createdAt: optionalTimestamp(item.createdAt),
      resolvedAt: optionalTimestamp(item.resolvedAt),
    };
  });
  unique(applications);
  unique(reminders);
  return {
    version: 1,
    applications,
    reminders,
    latestReport: value.latestReport ? validateReport(value.latestReport) : undefined,
    settings: validateSettings(value.settings),
  };
}

export function validateReport(report: Input): SavedReport {
  const list = (values: unknown) => {
    if (!Array.isArray(values) || values.length > 10) throw new Error("Invalid report.");
    return values.map((value) => field(value, 2000, true));
  };
  return {
    title: field(report.title, 200, true),
    summary: field(report.summary, 2000, true),
    insights: list(report.insights),
    recommendations: list(report.recommendations),
    generatedBy: "rules" as const,
    createdAt: timestamp(report.createdAt),
  };
}

// Merges a backup into the current data. Applications already present keep their details and gain the
// missing history; a differing copy counts as a conflict.
export function mergeData(current: VaultData, incoming: VaultData) {
  const apps = new Map(current.applications.map((app) => [app.id, app]));
  const mappedIds = new Map<string, string>();
  let conflicts = 0;
  let added = 0;
  for (const entry of incoming.applications) {
    const existing = apps.get(entry.id) ?? findDuplicate([...apps.values()], entry);
    if (existing) {
      const { id, history, updatedAt, ...details } = existing;
      const incomingDetails = application(entry);
      const historyIds = new Set(history.map((step) => step.id));
      const missing = entry.history.filter((step) => !historyIds.has(step.id));
      if (JSON.stringify(application(details)) !== JSON.stringify(incomingDetails)) conflicts++;
      if (existing.status === entry.status) {
        apps.set(id, {
          ...details,
          id,
          updatedAt,
          source: existing.source ?? entry.source,
          createdAt: existing.createdAt ?? entry.createdAt,
          jobClosedAt: existing.jobClosedAt ?? entry.jobClosedAt,
          lastFollowUpAt: existing.lastFollowUpAt ?? entry.lastFollowUpAt,
          lastStatusChangeAt: existing.lastStatusChangeAt ?? entry.lastStatusChangeAt,
          history: [...history, ...missing].sort((a, b) => a.changedAt.localeCompare(b.changedAt)),
        });
      }
      mappedIds.set(entry.id, id);
    } else {
      apps.set(entry.id, entry);
      mappedIds.set(entry.id, entry.id);
      added++;
    }
  }
  const reminders = new Map(current.reminders.map((item) => [item.id, item]));
  for (const entry of incoming.reminders) {
    if (!reminders.has(entry.id))
      reminders.set(entry.id, { ...entry, applicationId: mappedIds.get(entry.applicationId)! });
  }
  return {
    data: {
      ...current,
      applications: [...apps.values()],
      reminders: [...reminders.values()],
      latestReport: current.latestReport ?? incoming.latestReport,
    },
    summary: { added, conflicts, reminders: reminders.size - current.reminders.length },
  };
}
