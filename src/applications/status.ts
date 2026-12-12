import type { PlatformName } from "../job-boards/parsers/platform.ts";

export type ApplicationStatus =
  | "SAVED"
  | "CLICKED_APPLY"
  | "APPLIED"
  | "HR_SCREENING"
  | "INTERVIEW"
  | "TECHNICAL_TEST"
  | "USER_INTERVIEW"
  | "OFFER"
  | "ACCEPTED"
  | "REJECTED"
  | "WITHDRAWN"
  | "NO_INFO";

export const AUTO_STATUS_TARGETS = ["NO_INFO", "REJECTED", "WITHDRAWN"] as const;
export type AutoStatusTarget = (typeof AUTO_STATUS_TARGETS)[number];
export const DEFAULT_AUTO_STATUS: AutoStatusTarget = "NO_INFO";

/** Linear happy-path progression used for funnels & next-step suggestions. */
export const STATUS_PIPELINE: ApplicationStatus[] = [
  "APPLIED",
  "HR_SCREENING",
  "INTERVIEW",
  "TECHNICAL_TEST",
  "USER_INTERVIEW",
  "OFFER",
  "ACCEPTED",
];

const TERMINAL_STATUSES: ApplicationStatus[] = ["ACCEPTED", "REJECTED", "WITHDRAWN"];

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  SAVED: "Saved",
  CLICKED_APPLY: "Clicked Apply",
  APPLIED: "Applied",
  HR_SCREENING: "HR Screening",
  INTERVIEW: "Interview",
  TECHNICAL_TEST: "Technical Test",
  USER_INTERVIEW: "User Interview",
  OFFER: "Offer",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  NO_INFO: "No info",
};

/** Tailwind classes for status badges (Light & Dark). */
export const STATUS_STYLE: Record<ApplicationStatus, string> = {
  SAVED: "bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30",
  CLICKED_APPLY:
    "bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30",
  APPLIED: "bg-slate-100 text-slate-700 ring-slate-200/80 dark:bg-zinc-500/15 dark:text-zinc-300 dark:ring-zinc-500/30",
  HR_SCREENING: "bg-sky-50 text-sky-700 ring-sky-200/80 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/30",
  INTERVIEW:
    "bg-indigo-50 text-indigo-700 ring-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30",
  TECHNICAL_TEST:
    "bg-violet-50 text-violet-700 ring-violet-200/80 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30",
  USER_INTERVIEW:
    "bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200/80 dark:bg-fuchsia-500/15 dark:text-fuchsia-300 dark:ring-fuchsia-500/30",
  OFFER:
    "bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30",
  ACCEPTED:
    "bg-green-50 text-green-700 ring-green-200/80 dark:bg-green-500/15 dark:text-green-300 dark:ring-green-500/30",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30",
  WITHDRAWN:
    "bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30",
  NO_INFO: "bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-zinc-700/50 dark:text-zinc-200 dark:ring-zinc-600",
};

/** Chart hex colors mirroring STATUS_STYLE — stable per status, position-independent. */
const STATUS_CHART_COLORS: Record<ApplicationStatus, string> = {
  SAVED: "#94a3b8",
  CLICKED_APPLY: "#f59e0b",
  APPLIED: "#94a3b8", // slate
  HR_SCREENING: "#38bdf8", // sky
  INTERVIEW: "#6366f1", // indigo
  TECHNICAL_TEST: "#8b5cf6", // violet
  USER_INTERVIEW: "#d946ef", // fuchsia
  OFFER: "#10b981", // emerald
  ACCEPTED: "#059669", // green
  REJECTED: "#f43f5e", // rose red — matches the Rejected badge
  WITHDRAWN: "#f59e0b", // amber
  NO_INFO: "#71717a",
};

/** Palette fallback for unknown/unmapped statuses. */
const CHART_PALETTE = [
  "#94a3b8",
  "#38bdf8",
  "#6366f1",
  "#8b5cf6",
  "#d946ef",
  "#10b981",
  "#059669",
  "#f43f5e",
  "#f59e0b",
];

/**
 * Hex color for a status, e.g. Rejected is always red regardless of its
 * position in a chart's data array. Unknown statuses cycle the palette.
 */
export function statusChartColor(status: string, index = 0): string {
  const mapped = (STATUS_CHART_COLORS as Record<string, string>)[status.toUpperCase()];
  return mapped ?? CHART_PALETTE[index % CHART_PALETTE.length];
}

export const PLATFORMS = [
  "JobStreet",
  "Glints",
  "LinkedIn",
  "Kalibrr",
  "Indeed",
  "Others",
] as const satisfies readonly (PlatformName | "Others")[];

/** Fails to compile when a job board in src/job-boards/boards is missing from PLATFORMS. */
export type EveryBoardListed = AssertTrue<
  [Exclude<PlatformName, (typeof PLATFORMS)[number]>] extends [never] ? true : false
>;
type AssertTrue<T extends true> = T;

export const EMPLOYMENT_TYPES = ["Full-time", "Part-time", "Contract", "Internship", "Freelance"] as const;

/** Statuses considered "reached interview stage or beyond". */
export const INTERVIEW_STAGE_STATUSES: ApplicationStatus[] = [
  "INTERVIEW",
  "TECHNICAL_TEST",
  "USER_INTERVIEW",
  "OFFER",
  "ACCEPTED",
];

/** Statuses considered an offer. */
export const OFFER_STAGE_STATUSES: ApplicationStatus[] = ["OFFER", "ACCEPTED"];

export function isTerminal(status: ApplicationStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export function progressPercent(status: ApplicationStatus): number {
  if (status === "REJECTED" || status === "WITHDRAWN") return 100;
  const idx = STATUS_PIPELINE.indexOf(status);
  return Math.round(((idx + 1) / STATUS_PIPELINE.length) * 100);
}
