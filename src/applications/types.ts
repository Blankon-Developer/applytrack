import type { ApplicationStatus, AutoStatusTarget } from "./status.ts";
import type { InsightReport } from "../analytics/insight-rules.ts";

export type ApplicationSortField =
  "appliedAt" | "jobTitle" | "companyName" | "platform" | "status" | "lastStatusChangeAt" | "progress";
export type SortDirection = "asc" | "desc";

/** One status change in an application's history. */
export type StatusChange = {
  id: string;
  oldStatus: ApplicationStatus | null;
  newStatus: ApplicationStatus;
  changedAt: string;
  note?: string;
};

/** An application as stored in the vault. Dates are ISO strings. */
export type ApplicationRecord = {
  id: string;
  jobTitle: string;
  companyName: string;
  platform: string;
  location: string;
  companyLocation?: string;
  jobUrl: string;
  employmentType: string;
  salary: string;
  notes: string;
  /** The posting or application id on the job board. */
  externalId?: string;
  jobFlag: string;
  jobClosed: boolean;
  jobClosedAt?: string;
  source: "MANUAL" | "EXTENSION" | "IMPORT";
  status: ApplicationStatus;
  /** Set when the user chose the status, so a sync does not move it back. */
  statusManual?: boolean;
  /** When a job board last reported the status. */
  platformObservedAt?: string;
  appliedAt: string;
  appliedAtUnknown?: boolean;
  appliedAtApproximate?: boolean;
  createdAt?: string;
  updatedAt: string;
  lastStatusChangeAt?: string;
  lastFollowUpAt?: string;
  archived: boolean;
  history: StatusChange[];
};

export type ReminderRecord = {
  id: string;
  applicationId: string;
  type: "FOLLOW_UP" | "INTERVIEW_PREP" | "CUSTOM";
  message: string;
  dueAt: string;
  done: boolean;
  status?: "PENDING" | "DONE" | "DISMISSED";
  createdAt?: string;
  resolvedAt?: string;
};

export type Settings = {
  /** Minutes of inactivity before the vault locks, or null to never lock. */
  lockMinutes: number | null;
  notifications: boolean;
  /** Days without a status change before the inactivity rule applies, or null when it is off. */
  autoRejectDays?: number | null;
  autoStatusTarget?: AutoStatusTarget;
  lastBackupAt?: string;
  /** Job boards whose submissions are recorded automatically. */
  autoCapture?: Record<string, boolean>;
};

export type SavedReport = InsightReport & { createdAt: string };

/** Everything stored encrypted in the vault. */
export type VaultData = {
  version: 1;
  applications: ApplicationRecord[];
  reminders: ReminderRecord[];
  latestReport?: SavedReport;
  settings: Settings;
};

export type Application = Omit<
  ApplicationRecord,
  "history" | "appliedAt" | "createdAt" | "updatedAt" | "lastStatusChangeAt" | "jobUrl" | "jobFlag"
> & {
  appliedAt: Date;
  createdAt: Date;
  updatedAt: Date;
  lastStatusChangeAt: Date;
  jobUrl: string | null;
  jobFlag: string | null;
  statusHistory: ApplicationRecord["history"];
};
