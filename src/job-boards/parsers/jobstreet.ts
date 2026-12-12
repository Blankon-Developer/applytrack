/**
 * Normalizes JobStreet (SEEK Indonesia) applied-job nodes into application candidates.
 *
 * Data source (read from the "My activity → applied-jobs" page):
 *   POST https://id.jobstreet.com/graphql   operationName=GetAppliedJobs
 *   response: data.viewer.appliedJobs.edges[].node — one entry per submitted
 *   application, including the FULL status timeline (`events`) and job details
 *   (title / location / advertiser / salary). A single graphql response carries
 *   everything — no per-application detail requests are needed (unlike Glints).
 *
 * Pure functions only — no network, no database, so this can be unit tested
 * standalone.
 */

import { type PlatformApplicationCandidate, type PlatformStatusEvent } from "./platform.ts";

/* --------------------------------------------------------------- raw types */

type RawSeekDateTime = { dateTimeUtc?: string | null; shortAbsoluteLabel?: string | null };

/** One `appliedJobs.edges[].node` of the GetAppliedJobs response. */
type RawAppliedJobNode = {
  id?: string | null;
  /** Stable per-application request id (UUID) — used as externalId. */
  applicationRequestId?: string | null;
  isActive?: boolean | null;
  notes?: string | null;
  events?: Array<{
    status?: string | null;
    timestamp?: RawSeekDateTime | null;
  }> | null;
  appliedAt?: RawSeekDateTime | null;
  job?: {
    id?: string | null;
    title?: string | null;
    location?: { label?: string | null } | null;
    abstract?: string | null;
    listedAt?: RawSeekDateTime | null;
    advertiser?: { id?: string | null; name?: string | null } | null;
    salary?: { label?: string | null } | null;
    workTypes?: { label?: string | null } | null;
  } | null;
};

/* ------------------------------------------------- status / value mapping */

/** Canonical public job URL derived from the posting id. */
function jobStreetJobUrl(jobId: string): string {
  return `https://id.jobstreet.com/id/job/${jobId}`;
}

/* -------------------------------------------------------------- extraction */

function parseSeekDateTime(dt?: RawSeekDateTime | null): Date | undefined {
  const raw = dt?.dateTimeUtc;
  if (!raw) return undefined;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/**
 * Turn a GetAppliedJobs node into a candidate. Missing advertiser/location/
 * salary are tolerated; a job id plus either `appliedAt` or events is
 * mandatory.
 */
export function normalizeAppliedJobNode(node: RawAppliedJobNode): PlatformApplicationCandidate | undefined {
  const jobId = typeof node.job?.id === "string" && node.job.id.trim() ? node.job.id.trim() : null;
  if (!jobId || !/^\d+$/.test(jobId)) return undefined;

  const events: PlatformStatusEvent[] = (Array.isArray(node.events) ? node.events : [])
    .map((e) => {
      const at = parseSeekDateTime(e?.timestamp);
      return typeof e?.status === "string" && e.status && at
        ? ({ status: e.status, at } satisfies PlatformStatusEvent)
        : null;
    })
    .filter((e): e is PlatformStatusEvent => e !== null)
    .sort((a, b) => a.at.getTime() - b.at.getTime());

  const appliedAt = parseSeekDateTime(node.appliedAt) ?? events[0]?.at ?? undefined;
  if (!appliedAt) return undefined;

  const externalId =
    typeof node.applicationRequestId === "string" && node.applicationRequestId.trim()
      ? node.applicationRequestId.trim()
      : `job-${jobId}`;

  return {
    platform: "JobStreet",
    externalId,
    jobExternalId: jobId,
    appliedAt,
    // Last timeline event = where the application is now (e.g. NotSuitable).
    platformStatus: events.length ? events[events.length - 1].status : "Applied",
    jobTitle: cleanText(node.job?.title) || `JobStreet job ${jobId}`,
    companyName: cleanText(node.job?.advertiser?.name) || "Unknown Company",
    location: cleanText(node.job?.location?.label),
    // SEEK hands a pre-formatted label, e.g. "Rp 5.500.000 – Rp 7.000.000 per month".
    salary: cleanText(node.job?.salary?.label),
    employmentType: cleanText(node.job?.workTypes?.label),
    jobUrl: jobStreetJobUrl(jobId),
    timeline: events.length ? events : undefined,
    jobClosed: typeof node.isActive === "boolean" ? !node.isActive : undefined,
  };
}

function cleanText(value: unknown): string | undefined {
  return typeof value === "string" ? value.trim() || undefined : undefined;
}
