/**
 * Normalizes Glints API responses read in the signed-in browser session into
 * application candidates. Pure functions only — no network, no storage.
 *
 * Responses used (all authenticated glints.com endpoints):
 *  - GET  /api/me/applications?include=Job → list (job without company)
 *  - GET  /api/me/applications/{id}?…includeApplicationStatusTracking=true
 *      → per-application status timeline (status + date + message)
 *  - GET  /api/companies?…where={"id":{"$in":[…]}} → company names + location
 */

import { type PlatformApplicationCandidate, type PlatformStatusEvent } from "./platform.ts";

/* ------------------------------------------------------------------ types */

/**
 * Normalized application candidate ready for the sync service (platform set
 * to "Glints" by every parser here).
 */
type GlintsApplicationCandidate = PlatformApplicationCandidate;

/* ------------------------------------------------- status / value mapping */

/** Rough progression rank, used to merge conflicting views of one apply. */
const GLINTS_STATUS_RANK: Record<string, number> = {
  NEW: 0,
  IN_REVIEW: 1,
  ASSESSMENT: 2,
  INTERVIEWING: 3,
  OFFERED: 4,
  HIRED: 4,
  REJECTED: 4,
};

const EMPLOYMENT_TYPE_MAP: Record<string, string> = {
  FULL_TIME: "Full-time",
  PART_TIME: "Part-time",
  CONTRACT: "Contract",
  CONTRACTOR: "Contract",
  INTERNSHIP: "Internship",
  PROJECT_BASED: "Freelance",
};

function mapEmploymentType(raw?: string | null): string | undefined {
  return raw ? EMPLOYMENT_TYPE_MAP[raw.toUpperCase()] : undefined;
}

function formatSalary(salaries?: RawSalary[]): string | undefined {
  const first = (salaries ?? [])
    .filter((s) => typeof s.minAmount === "number" || typeof s.maxAmount === "number")
    .sort((a, b) => (a.minAmount ?? 0) - (b.minAmount ?? 0))[0];
  if (!first) return undefined;

  const min = first.minAmount ?? first.maxAmount;
  const max = first.maxAmount ?? first.minAmount;
  if (min == null || max == null) return undefined;
  const currency = first.CurrencyCode || "IDR";
  const fmt = (n: number) => n.toLocaleString("id-ID");
  const range = min === max ? fmt(min) : `${fmt(min)} – ${fmt(max)}`;
  const mode = first.salaryMode ? ` / ${first.salaryMode.toLowerCase()}` : "";
  return `${currency} ${range}${mode}`;
}

/**
 * Location: prefer the city from a hierarchical location path
 * (district → city → province → country); Glints levels: 1 country,
 * 2 province, 3 city, 4 district.
 */
function mapLocation(location?: RawLocation | null, country?: string | null): string | undefined {
  if (!location) return country ?? undefined;
  const parents = location.parents ?? [];
  const name = (row?: { name?: string | null; defaultName?: string | null }) => {
    const preferred = typeof row?.defaultName === "string" ? row.defaultName.trim() : "";
    const fallback = typeof row?.name === "string" ? row.name.trim() : "";
    return preferred || fallback || undefined;
  };
  const city = location.level === 3 ? name(location) : name(parents.find((p) => p.level === 3));
  const district = location.level === 4 ? name(location) : name(parents.find((p) => p.level === 4));
  const province = location.level === 2 ? name(location) : name(parents.find((p) => p.level === 2));
  return city ?? district ?? province ?? name(location) ?? country ?? undefined;
}

/** Canonical public job URL derived from the job UUID. */
function glintsJobUrl(jobId: string): string {
  return `https://glints.com/id/jobs/${jobId}`;
}

/* --------------------------------------------------------------- raw types */

type RawSalary = {
  minAmount?: number | null;
  maxAmount?: number | null;
  CurrencyCode?: string | null;
  salaryMode?: string | null;
};

type RawLocation = {
  name?: string | null;
  defaultName?: string | null;
  level?: number | null;
  parents?: Array<{ name?: string | null; defaultName?: string | null; level?: number | null }>;
};

// Shapes sliced out of the Glints API payloads. IDs are UUIDs.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RawJob = {
  id?: string | null;
  title?: string | null;
  type?: string | null;
  /** e.g. "OPEN" | "CLOSED" — a CLOSED posting no longer accepts applies. */
  status?: string | null;
  /** Set when the posting gets taken down (the "Loker Dihapus" chip). */
  closedAt?: string | null;
  /** Glints moderation flag, e.g. "VERIFIED_SCAM_FRAUD". */
  fraudReportFlag?: string | null;
  salaries?: RawSalary[];
  location?: RawLocation | null;
  country?: { name?: string | null; code?: string | null };
  CompanyId?: string | null;
  company?: RawCompanyReference | null; // GraphQL
  links?: {
    company?: RawCompanyReference | null;
    jobSalaries?: RawSalary[];
    city?: { name?: string | null } | null;
  } | null;
};

type RawCompanyReference = {
  id?: string;
  name?: string | null;
  brandName?: string | null;
  hierarchicalLocation?: RawLocation | null;
};

type RawApplication = {
  id: string;
  createdAt?: string | null;
  status?: string | null;
  source?: string | null;
  JobId?: string | null;
  job?: RawJob | null; // GraphQL shape
  links?: { job?: RawJob | null }; // REST shape
  applicationStatusTracking?: Array<{
    status?: string | null;
    createdAt?: string | null;
    message?: string | null;
  }> | null;
};

type RawCompany = {
  id: string;
  name?: string | null;
  brandName?: string | null;
  hierarchicalLocation?: RawLocation | null;
};
type CompanyInfo = { name?: string; location?: string };
type CompanyLookup = Record<string, CompanyInfo | undefined>;

type ParsedJson = { data?: unknown };

/* -------------------------------------------------------------- extraction */

function isUuid(v?: string | null): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function collectCompanies(json: unknown, bucket: CompanyLookup) {
  // Responses are JSON:API-ish: { links, data: [...], count }
  const list = (json as ParsedJson)?.data;
  if (!Array.isArray(list)) return;
  for (const c of list as RawCompany[]) {
    if (!isUuid(c?.id)) continue;
    bucket[c.id] = {
      name: c.brandName?.trim() || c.name?.trim() || undefined,
      location: mapLocation(c.hierarchicalLocation),
    };
  }
}

function normalizeApplication(raw: RawApplication, companies: CompanyLookup): GlintsApplicationCandidate | undefined {
  const externalId = raw.id;
  const job = raw.job ?? raw.links?.job ?? undefined;
  if (!isUuid(externalId) || !isUuid(job?.id) || !raw.createdAt) return undefined;

  // Company sources, best first: GraphQL inline → JSON:API links inline →
  // the separately-fetched /api/companies payloads.
  const inlineCompany = job!.company ?? job!.links?.company;
  const linkedCompany = companies[job!.CompanyId || inlineCompany?.id || ""];
  const company: CompanyInfo | undefined =
    inlineCompany || linkedCompany
      ? {
          name: inlineCompany?.brandName?.trim() || inlineCompany?.name?.trim() || linkedCompany?.name,
          location: mapLocation(inlineCompany?.hierarchicalLocation) ?? linkedCompany?.location,
        }
      : undefined;
  const jobLocation = job!.links?.city?.name || mapLocation(job!.location, job!.country?.name);

  let timeline: PlatformStatusEvent[] | undefined;
  if (Array.isArray(raw.applicationStatusTracking)) {
    const events = raw.applicationStatusTracking
      .filter((e) => e?.status && e?.createdAt)
      .map((e) => ({
        status: String(e.status).toUpperCase(),
        at: new Date(e.createdAt as string),
        message: e.message ?? undefined,
      }))
      .sort((a, b) => a.at.getTime() - b.at.getTime());
    if (events.length) timeline = events;
  }

  return {
    externalId,
    jobExternalId: job!.id,
    appliedAt: new Date(raw.createdAt),
    platform: "Glints",
    platformStatus: (raw.status ?? "NEW").toUpperCase(),
    jobTitle: (job!.title ?? "").trim() || `Glints job ${job!.id.slice(0, 8)}`,
    // Brand name is what the user sees on Glints ("Migoz Group");
    // fall back to the legal entity name.
    companyName: company?.name ?? "Unknown Company",
    location: jobLocation,
    companyLocation: company?.location,
    employmentType: mapEmploymentType(job!.type),
    salary: formatSalary(job!.salaries ?? job!.links?.jobSalaries),
    jobUrl: glintsJobUrl(job!.id),
    timeline,
    // Job-posting signal the Glints UI renders as chips: "Loker Dihapus" /
    // "Tidak lagi menerima lamaran" (status CLOSED) and the moderation flag
    // (e.g. VERIFIED_SCAM_FRAUD = "indikasi penipuan"). The application
    // status itself is unchanged by these.
    jobClosed: String(job!.status ?? "").toUpperCase() === "CLOSED" || Boolean(job!.closedAt),
    jobClosedAt: job!.closedAt ? new Date(job!.closedAt) : null,
    jobFlag: job!.fraudReportFlag ?? null,
  };
}

function lastEventAt(timeline?: PlatformStatusEvent[]): number {
  return timeline?.length ? timeline[timeline.length - 1].at.getTime() : 0;
}

/**
 * Merge two views of the same application (e.g. one from the paged list,
 * one from a detail response). Views may be partial.
 */
function mergeCandidate(
  prev: PlatformApplicationCandidate,
  next: PlatformApplicationCandidate,
): PlatformApplicationCandidate {
  const prevAt = lastEventAt(prev.timeline);
  const nextAt = lastEventAt(next.timeline);

  const timeline = nextAt >= prevAt ? next.timeline : prev.timeline;
  const timelineStatus = timeline?.length ? timeline[timeline.length - 1].status : undefined;

  const platformStatus =
    timelineStatus ??
    ((GLINTS_STATUS_RANK[prev.platformStatus] ?? 0) > (GLINTS_STATUS_RANK[next.platformStatus] ?? 0)
      ? prev.platformStatus
      : next.platformStatus);

  return {
    externalId: prev.externalId,
    jobExternalId: prev.jobExternalId || next.jobExternalId,
    appliedAt: prev.appliedAt.getTime() <= next.appliedAt.getTime() ? prev.appliedAt : next.appliedAt,
    platform: "Glints",
    platformStatus,
    // Keep the richer job title (GraphQL gives exact casing, list may vary).
    jobTitle: next.jobTitle.length > prev.jobTitle.length ? next.jobTitle : prev.jobTitle,
    companyName: prev.companyName !== "Unknown Company" ? prev.companyName : next.companyName,
    location: prev.location ?? next.location,
    companyLocation: prev.companyLocation ?? next.companyLocation,
    employmentType: prev.employmentType ?? next.employmentType,
    salary: prev.salary ?? next.salary,
    jobUrl: prev.jobUrl || next.jobUrl,
    timeline,
    // Either view may know about the posting being closed/flagged — union them.
    jobClosed: Boolean(prev.jobClosed) || Boolean(next.jobClosed),
    jobClosedAt: prev.jobClosedAt ?? next.jobClosedAt ?? null,
    jobFlag: prev.jobFlag ?? next.jobFlag ?? null,
  };
}

/**
 * Dedupe/merge collector for raw Glints application payloads.
 */
export function createGlintsAggregator() {
  const companies: CompanyLookup = {};
  const byId = new Map<string, GlintsApplicationCandidate>();
  let companiesSeen = 0;

  const agg = {
    get companiesFound() {
      return Object.keys(companies).length;
    },
    get candidates(): GlintsApplicationCandidate[] {
      return [...byId.values()].sort((a, b) => b.appliedAt.getTime() - a.appliedAt.getTime());
    },

    /** Feed any raw JSON:API-style application list/rest/detail payload. */
    takeApplications(list: unknown) {
      if (!Array.isArray(list)) return;
      for (const raw of list as RawApplication[]) {
        if (!raw || !isUuid(raw.id)) continue;
        const next = normalizeApplication(raw, companies);
        if (!next) continue;
        const prev = byId.get(next.externalId);
        byId.set(next.externalId, prev ? mergeCandidate(prev, next) : next);
      }
    },

    /** Feed a /api/companies response for name & location enrichment. */
    absorbCompanies(json: unknown) {
      const before = agg.companiesFound;
      collectCompanies(json, companies);
      companiesSeen = Math.max(companiesSeen, agg.companiesFound - before);
    },

    /** Fill missing application locations from GET /api/v2/job/{id}. */
    absorbJobLocations(jobs: unknown) {
      const rows = Array.isArray(jobs) ? jobs : [jobs];
      const locations = new Map<string, string>();
      for (const row of rows as Array<{ id?: string; location?: RawLocation | null }>) {
        if (!isUuid(row?.id)) continue;
        const location = mapLocation(row.location);
        if (location) locations.set(row.id, location);
      }
      for (const candidate of byId.values()) {
        if (!candidate.location) candidate.location = locations.get(candidate.jobExternalId);
      }
    },
  };
  void companiesSeen;
  return agg;
}
