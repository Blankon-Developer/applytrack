// Reading Kalibrr application history from a signed-in Kalibrr tab.
import { mapPlatformStatus } from "../parsers/index.ts";
import { date, text, type RawObject, type SourceRow } from "../row-values.ts";
import { scriptResult } from "./page-script.ts";

/** A posting as Kalibrr's API returns it (only the fields read here). */
type KalibrrJob = {
  id?: unknown;
  name?: unknown;
  slug?: unknown;
  active?: unknown;
  application_end_date?: unknown;
  tenure?: unknown;
  base_salary?: unknown;
  maximum_salary?: unknown;
  salary_currency?: unknown;
  salary_interval?: unknown;
  salary_shown?: unknown;
  google_location?: { formatted_address?: unknown; raw_string?: unknown };
  company?: { name?: unknown; code?: unknown };
  company_info?: { name?: unknown; code?: unknown };
};

/** One entry of the candidate's applications list. */
type KalibrrApplication = {
  job?: KalibrrJob;
  job_id?: unknown;
  date_application_completed?: unknown;
  state_category?: { name?: unknown };
};

/** A completed application as the injected reader reports it. */
export type KalibrrCandidate = {
  id: string;
  jobTitle: string;
  companyName: string;
  companyCode: string;
  slug: string;
  appliedAt: string;
  platformStatus: string;
  location: string;
  tenure: string;
  baseSalary?: number;
  maximumSalary?: number;
  salaryCurrency: string;
  salaryInterval: string;
  salaryShown: boolean;
  jobClosed?: boolean;
  jobClosedAt?: string;
};

// Reads the applications list in the tab, with posting details.
export async function readKalibrrHistory(tab: chrome.tabs.Tab): Promise<{ jobs: KalibrrCandidate[]; skipped: number }> {
  const result = (await scriptResult(tab, readKalibrrApplications, [true])) as
    { jobs?: KalibrrCandidate[]; skipped: number; error?: string } | undefined;
  if (!Array.isArray(result?.jobs)) throw new Error(result?.error ?? "Could not read applications from Kalibrr.");
  return result as { jobs: KalibrrCandidate[]; skipped: number };
}

// Injected into a Kalibrr tab, so it must not use anything outside its own body.
export async function readKalibrrApplications(
  enrichDetails = false,
): Promise<{ error: string } | { jobs: KalibrrCandidate[]; skipped: number }> {
  if (location.protocol !== "https:" || !/(^|\.)kalibrr\.(com|id)$/i.test(location.hostname)) {
    return { error: "Open a Kalibrr tab to sync." };
  }

  const query = new URLSearchParams({
    with_status: "true",
    with_profiler_status: "true",
    with_app_feedback_status: "true",
  });
  let rows: unknown;
  try {
    const response = await fetch(`/api/candidate/job_applications?${query}`, {
      credentials: "same-origin",
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
      headers: { Accept: "application/json" },
    });
    if (response.status === 401 || response.status === 403 || response.type === "opaqueredirect") {
      return { error: "Open a tab where you are signed in to Kalibrr as a job seeker, then try again." };
    }
    if (response.status === 404) {
      return {
        error:
          "This Kalibrr site does not serve the candidate application list. Switch to your signed-in job seeker tab.",
      };
    }
    if (!response.ok) return { error: `Kalibrr returned HTTP ${response.status}.` };
    rows = await response.json();
  } catch {
    return { error: "Could not load applications from this Kalibrr tab. Check your Kalibrr session and try again." };
  }

  if (!Array.isArray(rows)) return { error: "Kalibrr did not return an applications list. Sign in and try again." };
  const text = (value: unknown, max = 200) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  const lifecycle = (job: KalibrrJob | undefined): Pick<KalibrrCandidate, "jobClosed" | "jobClosedAt"> => {
    const endTime = Date.parse(job?.application_end_date as string);
    const deadlinePassed = Number.isFinite(endTime) && endTime < Date.now();
    const closed = job?.active === false || deadlinePassed;
    return {
      ...(typeof job?.active === "boolean" || deadlinePassed ? { jobClosed: closed } : {}),
      ...(closed && deadlinePassed ? { jobClosedAt: new Date(endTime).toISOString() } : {}),
    };
  };
  const metadata = (job: KalibrrJob) => ({
    location: text(job.google_location?.formatted_address) || text(job.google_location?.raw_string),
    tenure: text(job.tenure, 100),
    baseSalary: typeof job.base_salary === "number" ? job.base_salary : undefined,
    maximumSalary: typeof job.maximum_salary === "number" ? job.maximum_salary : undefined,
    salaryCurrency: text(job.salary_currency, 10),
    salaryInterval: text(job.salary_interval, 30),
    salaryShown: job.salary_shown === true,
  });
  const jobs = new Map<string, KalibrrCandidate>();
  for (const row of rows as (KalibrrApplication | null)[]) {
    const job = row?.job;
    const id = String(row?.job_id ?? "");
    const jobTitle = text(job?.name);
    const companyName = text(job?.company?.name) || text(job?.company_info?.name);
    const companyCode = text(job?.company?.code) || text(job?.company_info?.code);
    const slug = text(job?.slug);
    const appliedAt = Date.parse(row?.date_application_completed as string);
    if (!/^\d{1,24}$/.test(id) || !jobTitle || !companyName || !companyCode || !slug || !Number.isFinite(appliedAt))
      continue;
    const candidate: KalibrrCandidate = {
      id,
      jobTitle,
      companyName,
      companyCode,
      slug,
      appliedAt: new Date(appliedAt).toISOString(),
      platformStatus: text(row!.state_category?.name, 100) || "Application Complete",
      ...metadata(job!),
      ...lifecycle(job),
    };
    jobs.set(id, candidate);
  }
  if (enrichDetails) {
    const queue = [...jobs.values()].filter((job) => !job.tenure || job.salaryShown !== true || !job.location).values();
    const timeout = AbortSignal.timeout(12_000);
    await Promise.all(
      Array.from({ length: Math.min(jobs.size, 6) }, async () => {
        for (const candidate of queue) {
          if (timeout.aborted) break;
          try {
            const response = await fetch("/kjp/jobs/" + candidate.id, {
              credentials: "same-origin",
              redirect: "error",
              signal: timeout,
              headers: { Accept: "application/json" },
            });
            if (!response.ok) continue;
            const job: KalibrrJob | null = await response.json();
            if (job && String(job.id) === candidate.id) {
              const details = metadata(job);
              Object.assign(candidate, details, { location: details.location || candidate.location });
              const detailLifecycle = lifecycle(job);
              if (candidate.jobClosed === undefined || detailLifecycle.jobClosed === true) {
                Object.assign(candidate, detailLifecycle);
              }
            }
          } catch {
            // The main list remains usable if job details are unavailable.
          }
        }
      }),
    );
  }
  return { jobs: [...jobs.values()], skipped: rows.length - jobs.size };
}

// Injected into a Kalibrr tab, so it must not use anything outside its own body.
export async function readKalibrrPostingLocation(expectedOrigin: string, jobId: string): Promise<string> {
  if (location.origin !== expectedOrigin || !/^\d{1,24}$/.test(jobId)) return "";
  const response = await fetch("/kjp/jobs/" + jobId, {
    credentials: "same-origin",
    redirect: "error",
    signal: AbortSignal.timeout(4_000),
    headers: { Accept: "application/json" },
  });
  if (!response.ok) return "";
  const job: KalibrrJob | null = await response.json();
  if (String(job?.id) !== jobId) return "";
  const address = [job!.google_location?.formatted_address, job!.google_location?.raw_string].find(
    (value): value is string => typeof value === "string" && Boolean(value.trim()),
  );
  return address?.trim().slice(0, 200) ?? "";
}

// The location shown on a Kalibrr posting, read with the user's session in the tab, or "".
export async function fetchKalibrrPostingLocation(
  tab: chrome.tabs.Tab,
  origin: string,
  id: string,
): Promise<string | undefined> {
  return scriptResult(tab, readKalibrrPostingLocation, [origin, id]).catch(() => "");
}

// The salary range Kalibrr shows, formatted in its currency, or "" when the posting hides it.
function kalibrrSalary(job: RawObject): string {
  const currency = job.salaryCurrency as string;
  if (job.salaryShown !== true || !/^[A-Z]{3}$/.test(currency)) return "";
  const values = [job.baseSalary, job.maximumSalary].filter(
    (value): value is number => typeof value === "number" && Number.isFinite(value) && value > 0,
  );
  if (!values.length) return "";
  const format = new Intl.NumberFormat(currency === "IDR" ? "id-ID" : "en", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  });
  const range = [...new Set(values)]
    .sort((a, b) => a - b)
    .map((value) => format.format(value))
    .join(" – ");
  return range + (job.salaryInterval ? " / " + text(job.salaryInterval, 30) : "");
}

// Turns the applications read from Kalibrr into rows for the sync. Rows without a valid id,
// company code, slug or applied date are dropped.
export function kalibrrRows(payload: { jobs: RawObject[] }): SourceRow[] {
  return payload.jobs.flatMap((job) => {
    const validSegment = (value: unknown): value is string =>
      typeof value === "string" && value.length <= 200 && /^[^/\\]+$/.test(value) && ![".", ".."].includes(value);
    if (
      !/^\d{1,24}$/.test(String(job?.id ?? "")) ||
      !validSegment(job.companyCode) ||
      !validSegment(job.slug) ||
      !date(job.appliedAt)
    )
      return [];
    return [
      {
        jobTitle: job.jobTitle,
        companyName: job.companyName,
        location: job.location,
        externalId: String(job.id),
        appliedAt: job.appliedAt,
        jobUrl:
          "https://www.kalibrr.id/c/" +
          encodeURIComponent(job.companyCode) +
          "/jobs/" +
          String(job.id) +
          "/" +
          encodeURIComponent(job.slug),
        jobClosed: typeof job.jobClosed === "boolean" ? job.jobClosed : undefined,
        jobClosedAt: date(job.jobClosedAt),
        employmentType: job.tenure,
        salary: kalibrrSalary(job),
        status: mapPlatformStatus("Kalibrr", text(job.platformStatus, 100)),
      },
    ];
  });
}
