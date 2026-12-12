// Reading Glints application history through the Glints API, with the user's signed-in session.
import { aggregateGlintsPayloads } from "../parsers/index.ts";
import type { PlatformApplicationCandidate } from "../parsers/platform.ts";
import type { GlintsRawPayloads } from "../parsers/glints-client.ts";
import type { SourceRow } from "../row-values.ts";
import { timelineRows } from "./timeline-rows.ts";

// The parts of Glints API responses read here. Everything else is passed on to the parsers as is.
type GlintsLocation = { name?: unknown; defaultName?: unknown; level?: unknown; parents?: GlintsLocation[] };
type GlintsJob = {
  id?: unknown;
  title?: unknown;
  CompanyId?: unknown;
  company?: { id?: unknown };
  location?: GlintsLocation;
  country?: { name?: unknown };
  links?: { company?: { id?: unknown }; city?: { name?: unknown } };
};
type GlintsApplication = { id?: unknown; createdAt?: unknown; job?: GlintsJob; links?: { job?: GlintsJob } };
type GlintsResponse<T> = { data?: T; count?: unknown } | null | undefined;

const GLINTS_ORIGIN = "https://glints.com";

const PAGE_SIZE = 20;

const MAX_PAGES = 50;

const MAX_DETAILS = 500;

const MAX_JOB_LOCATION_LOOKUPS = 100;

const JOB_LOCATION_CONCURRENCY = 4;

const JOB_LOCATION_TIMEOUT_MS = 5_000;

const PULL_DELAY_MS = 300;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function detailInclude() {
  return encodeURIComponent(
    JSON.stringify([
      {
        association: "Job",
        include: [
          { association: "Company", attributes: ["id", "name", "brandName", "logo"] },
          { association: "JobSkills" },
          { association: "Groups" },
          { association: "JobSalaries" },
          { association: "City" },
          { association: "Country" },
        ],
      },
    ]),
  );
}

async function glintsGetJson<T = unknown>(path: string, signal?: AbortSignal): Promise<GlintsResponse<T>> {
  const res = await fetch(GLINTS_ORIGIN + path, {
    credentials: "include",
    headers: { Accept: "application/json, text/plain, */*" },
    ...(signal ? { signal } : {}),
  });
  if (res.status === 401) {
    throw new Error("Glints session expired — open glints.com and log in");
  }
  if (res.status === 403) {
    const text = await res.text().catch(() => "");
    if (/^\s*<!doctype/i.test(text)) {
      throw new Error("Glints firewall blocked this request — open glints.com in this browser and retry");
    }
    throw new Error("Glints session expired — open glints.com and log in");
  }
  if (!res.ok) {
    throw new Error(`Glints API returned HTTP ${res.status}`);
  }
  return res.json();
}

// The application the Glints apply modal just confirmed: the only recent one with this title and company.
export async function findRecentGlintsApplication(
  title: string,
  company: string,
  observedAt: string,
): Promise<PlatformApplicationCandidate | undefined> {
  const clean = (value: unknown) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ").toLowerCase() : "");
  const expectedTitle = clean(title);
  const expectedCompany = clean(company);
  const observed = Date.parse(observedAt);
  if (!expectedTitle || !expectedCompany || !Number.isFinite(observed)) return undefined;
  const json = await glintsGetJson<GlintsApplication[]>(
    "/api/me/applications?limit=20&offset=0&include=Job&order=createdAt%20DESC",
    AbortSignal.timeout(5_000),
  );
  const rows = Array.isArray(json?.data) ? json!.data!.slice(0, 20) : [];
  const margin = 10 * 60_000;
  const shortlist = rows.filter((row) => {
    const job = row?.job ?? row?.links?.job;
    return (
      clean(job?.title) === expectedTitle &&
      Math.abs(Date.parse(row?.createdAt as string) - observed) <= margin &&
      typeof row?.id === "string" &&
      UUID_RE.test(row.id)
    );
  });
  if (!shortlist.length || shortlist.length > 3) return undefined;
  const details = (
    await Promise.all(
      shortlist.map((row) =>
        glintsGetJson<GlintsApplication>(
          `/api/me/applications/${String(row.id)}?includeApplicationStatusTracking=true&include=${detailInclude()}`,
          AbortSignal.timeout(5_000),
        ).catch(() => undefined),
      ),
    )
  ).filter(Boolean);
  const companyIds = [
    ...new Set(
      details
        .map((entry) => {
          const job = entry?.data?.job ?? entry?.data?.links?.job;
          const inlineCompany = job?.company ?? job?.links?.company;
          return job?.CompanyId ?? inlineCompany?.id;
        })
        .filter((id): id is string => typeof id === "string" && UUID_RE.test(id)),
    ),
  ];
  const companies: unknown[] = [];
  if (companyIds.length) {
    const attributes = encodeURIComponent(JSON.stringify(["id", "name", "brandName", "logo", "LocationId"]));
    const where = encodeURIComponent(JSON.stringify({ id: { $in: companyIds } }));
    companies.push(
      await glintsGetJson(
        `/api/companies?includeHierarchicalLocation=true&attributes=${attributes}&where=${where}`,
        AbortSignal.timeout(5_000),
      ).catch(() => undefined),
    );
  }
  const matches = aggregateGlintsPayloads({ list: shortlist, details, companies }).candidates.filter(
    (row) =>
      clean(row.jobTitle) === expectedTitle &&
      clean(row.companyName) === expectedCompany &&
      Math.abs(Date.parse(String(row.appliedAt)) - observed) <= margin,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

// The application Glints reports for a submission seen on the page, retried briefly while Glints catches up.
export async function findGlintsSubmittedApplication(
  jobId: string,
  applicationId: string,
  appliedAt: string,
): Promise<PlatformApplicationCandidate | undefined> {
  if (
    !UUID_RE.test(jobId ?? "") ||
    !UUID_RE.test(applicationId ?? "") ||
    typeof appliedAt !== "string" ||
    !Number.isFinite(Date.parse(appliedAt))
  )
    return undefined;
  const submittedAt = Date.parse(appliedAt);
  let detail: GlintsResponse<GlintsApplication>;
  for (let attempt = 0; attempt < 3; attempt++) {
    detail = await glintsGetJson<GlintsApplication>(
      `/api/me/applications/${applicationId}?includeApplicationStatusTracking=true&include=${detailInclude()}`,
      AbortSignal.timeout(5_000),
    ).catch(() => undefined);
    const row = detail?.data;
    const job = row?.job ?? row?.links?.job;
    const createdAt = Date.parse(row?.createdAt as string);
    if (
      row?.id === applicationId &&
      job?.id === jobId &&
      Number.isFinite(createdAt) &&
      Math.abs(createdAt - submittedAt) <= 5 * 60_000
    )
      break;
    detail = undefined;
    if (attempt < 2) await sleep(250 * (attempt + 1));
  }
  const row = detail?.data;
  const job = row?.job ?? row?.links?.job;
  if (
    row?.id !== applicationId ||
    job?.id !== jobId ||
    Math.abs(Date.parse(row.createdAt as string) - submittedAt) > 5 * 60_000
  )
    return undefined;
  const inlineCompany = job!.company ?? job!.links?.company;
  const companyId = job!.CompanyId ?? inlineCompany?.id;
  const companies: unknown[] = [];
  if (typeof companyId === "string" && UUID_RE.test(companyId)) {
    const attributes = encodeURIComponent(JSON.stringify(["id", "name", "brandName", "logo", "LocationId"]));
    const where = encodeURIComponent(JSON.stringify({ id: { $in: [companyId] } }));
    companies.push(
      await glintsGetJson(
        `/api/companies?includeHierarchicalLocation=true&attributes=${attributes}&where=${where}`,
        AbortSignal.timeout(5_000),
      ).catch(() => undefined),
    );
  }
  const [candidate] = aggregateGlintsPayloads({ list: [], details: [detail], companies }).candidates;
  return candidate?.companyName !== "Unknown Company" ? candidate : undefined;
}

// Whether the job already names a city, region or country, so its posting need not be fetched for one.
function hasReadableGlintsLocation(job: GlintsJob | undefined): boolean {
  const location = job?.location;
  const hasText = (value: unknown) => typeof value === "string" && Boolean(value.trim());
  return Boolean(
    hasText(job?.links?.city?.name) ||
    hasText(location?.name) ||
    hasText(location?.defaultName) ||
    (Array.isArray(location?.parents) &&
      location.parents.some(
        (parent) =>
          [2, 3, 4].includes(parent?.level as number) && (hasText(parent?.name) || hasText(parent?.defaultName)),
      )) ||
    hasText(job?.country?.name),
  );
}

// Pulls the applications list, their status timelines, company details and missing posting locations.
// Postings in knownLocationJobIds already have a saved location and are not looked up again.
export async function readGlintsHistory(knownLocationJobIds: unknown = []): Promise<GlintsRawPayloads> {
  const knownJobIds = new Set(
    (Array.isArray(knownLocationJobIds) ? knownLocationJobIds : []).filter(
      (id): id is string => typeof id === "string" && UUID_RE.test(id),
    ),
  );
  const list: GlintsApplication[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const json = await glintsGetJson<GlintsApplication[]>(
      `/api/me/applications?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}&include=Job&order=createdAt%20DESC`,
    );
    const rows = Array.isArray(json?.data) ? json!.data! : [];
    list.push(...rows);
    const total = typeof json?.count === "number" ? json!.count : list.length;
    if (rows.length < PAGE_SIZE || list.length >= total) break;
  }

  const applicationIds: string[] = [];
  const jobIds = new Set<string>();
  const companyIds = new Set<string>();
  for (const row of list) {
    if (typeof row?.id === "string" && UUID_RE.test(row.id)) {
      applicationIds.push(row.id);
    }
    const job = row?.job ?? row?.links?.job;
    if (typeof job?.id === "string" && UUID_RE.test(job.id)) {
      jobIds.add(job.id);
      if (hasReadableGlintsLocation(job)) knownJobIds.add(job.id);
    }
    const companyId = job?.CompanyId ?? job?.company?.id ?? job?.links?.company?.id;
    if (typeof companyId === "string" && UUID_RE.test(companyId)) {
      companyIds.add(companyId);
    }
  }

  const companies: unknown[] = [];
  const attributes = encodeURIComponent(JSON.stringify(["id", "name", "brandName", "logo", "LocationId"]));
  const companyChunk: string[] = [];
  for (const id of companyIds) {
    companyChunk.push(id);
    if (companyChunk.length === 40) {
      const where = encodeURIComponent(JSON.stringify({ id: { $in: companyChunk.slice() } }));
      companies.push(
        await glintsGetJson(`/api/companies?includeHierarchicalLocation=true&attributes=${attributes}&where=${where}`),
      );
      companyChunk.length = 0;
      await sleep(PULL_DELAY_MS);
    }
  }
  if (companyChunk.length) {
    const where = encodeURIComponent(JSON.stringify({ id: { $in: companyChunk.slice() } }));
    companies.push(
      await glintsGetJson(`/api/companies?includeHierarchicalLocation=true&attributes=${attributes}&where=${where}`),
    );
  }

  const details: GlintsResponse<GlintsApplication>[] = [];
  for (const id of applicationIds.slice(0, MAX_DETAILS)) {
    details.push(
      await glintsGetJson<GlintsApplication>(
        `/api/me/applications/${id}?includeApplicationStatusTracking=true&include=${detailInclude()}`,
      ),
    );
    await sleep(PULL_DELAY_MS);
  }

  for (const detail of details) {
    const job = detail?.data?.job ?? detail?.data?.links?.job;
    if (typeof job?.id === "string" && UUID_RE.test(job.id) && hasReadableGlintsLocation(job)) {
      knownJobIds.add(job.id);
    }
  }

  const jobLocations: unknown[] = [];
  const missingLocationIds = [...jobIds].filter((id) => !knownJobIds.has(id)).slice(0, MAX_JOB_LOCATION_LOOKUPS);
  const locationDeadline = Date.now() + 35_000;
  for (let start = 0; start < missingLocationIds.length; start += JOB_LOCATION_CONCURRENCY) {
    const remaining = locationDeadline - Date.now();
    if (remaining <= 0) break;
    const batch = missingLocationIds.slice(start, start + JOB_LOCATION_CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (id) => {
        try {
          const json = await glintsGetJson<{ id?: unknown }>(
            `/api/v2/job/${id}`,
            AbortSignal.timeout(Math.min(JOB_LOCATION_TIMEOUT_MS, remaining)),
          );
          return json?.data?.id === id ? json!.data : undefined;
        } catch {
          // Location enrichment is optional; keep the applications and timelines.
          return undefined;
        }
      }),
    );
    jobLocations.push(...results.filter(Boolean));
    if (start + JOB_LOCATION_CONCURRENCY < missingLocationIds.length) {
      await sleep(PULL_DELAY_MS);
    }
  }

  return { list, details, companies, jobLocations };
}

// Turns the pulled responses into sync rows, one per application with its status timeline.
export function glintsRows(payload: GlintsRawPayloads): SourceRow[] {
  return timelineRows("Glints", aggregateGlintsPayloads(payload).candidates);
}
