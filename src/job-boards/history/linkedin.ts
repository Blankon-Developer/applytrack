// Reading LinkedIn application history from the signed-in Job Tracker.
import { linkedInStage } from "../platforms.ts";
import { scriptResult } from "./page-script.ts";
import type { RawObject, SourceRow } from "../row-values.ts";

type Stage = "applied" | "clicked_apply";

/** A job on a Job Tracker list, as the injected reader reports it. */
export type TrackerJob = {
  id: string;
  jobTitle: string;
  companyName: string;
  location: string;
  appliedAt?: string;
  appliedAtApproximate?: boolean;
};

/** The part of a React fiber the reader walks to find a job's link. */
type Fiber = {
  return?: Fiber;
  memoizedProps?: {
    viewTrackingSpecs?: { viewName?: string };
    triggers?: { action?: { actions?: { value?: { content?: { url?: { urlValue?: { url?: unknown } } } } }[] } }[];
  };
};

const delay = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

// Reads the Applied or Clicked Apply list of LinkedIn's Job Tracker, opening it in a background tab
// unless the given tab already shows it.
export async function readLinkedInHistory(tab: chrome.tabs.Tab): Promise<{ stage: Stage; jobs: TrackerJob[] }> {
  const stage = linkedInStage(tab.url) ?? "applied";
  const ownTab = !linkedInStage(tab.url);
  const tracker = ownTab
    ? await chrome.tabs.create({
        active: false,
        windowId: tab.windowId,
        url: "https://www.linkedin.com/jobs-tracker/?stage=" + stage,
      })
    : tab;
  try {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const current = await chrome.tabs.get(tracker.id!);
      if (current.status === "complete" && linkedInStage(current.url) === stage) {
        const jobs = await scriptResult(tracker, readLinkedInTrackerJobs, [stage]);
        if (Array.isArray(jobs)) return { stage, jobs };
      } else if (
        current.status === "complete" &&
        /\/(?:login|checkpoint|authwall)(?:[/?#]|$)/i.test(current.url ?? "")
      ) {
        break;
      }
      await delay(500);
    }
    throw new Error("Sign in to LinkedIn and open the Applied or Clicked Apply list in Job Tracker.");
  } finally {
    if (ownTab) await chrome.tabs.remove(tracker.id!).catch(() => {});
  }
}

// Injected into the Job Tracker tab, so it must not use anything outside its own body.
// Returns the jobs, [] for a list that says it is empty, or null while the list has not loaded.
export function readLinkedInTrackerJobs(stage: Stage): TrackerJob[] | null {
  if (!/^\/jobs-tracker\/?$/.test(location.pathname) || new URLSearchParams(location.search).get("stage") !== stage)
    return null;

  const root = document.querySelector<HTMLElement>("main, [role='main']") ?? document.body;
  const jobLinkSelector = "a[href*='/jobs/view/']";
  const jobs = new Map<string, TrackerJob>();
  const linesOf = (element: HTMLElement) =>
    (element.innerText ?? "")
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/\s+/g, " "))
      .filter(Boolean);
  function readAppliedAt(row: HTMLElement, titleIndex: number): Pick<TrackerJob, "appliedAt" | "appliedAtApproximate"> {
    if (stage !== "applied") return {};
    for (const time of row.querySelectorAll("time[datetime]")) {
      const container = time.closest<HTMLElement>("div, li, td");
      const label = container?.innerText?.trim() ?? "";
      if (!/^(?:applied|dilamar)\b/i.test(label) || container!.querySelector("time[datetime]") !== time) continue;
      const raw = time.getAttribute("datetime")!;
      if (!/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(raw)) continue;
      const timestamp = Date.parse(raw.length === 10 ? raw + "T12:00:00" : raw);
      if (Number.isFinite(timestamp)) return { appliedAt: new Date(timestamp).toISOString() };
    }
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const aliases: Record<string, string> = { mei: "may", agu: "aug", ags: "aug", okt: "oct", des: "dec" };
    for (const line of linesOf(row).slice(titleIndex + 1)) {
      const label = line.match(/^(?:applied|dilamar)(?:\s+(?:on|pada))?[\s:·]+([^(]+?)(?:\s*\(.*)?$/i)?.[1]?.trim();
      if (!label) continue;
      const relative = label.match(/^(\d+)\s*([a-z]+)\s+(?:yang lalu|ago)$/i);
      if (relative) {
        const indonesian = /\byang lalu$/i.test(label);
        const units: Record<string, number> = {
          m: 1,
          min: 1,
          mins: 1,
          minute: 1,
          minutes: 1,
          menit: 1,
          j: 60,
          jam: 60,
          hour: 60,
          hours: 60,
          h: indonesian ? 1440 : 60,
          hr: indonesian ? 1440 : 60,
          d: 1440,
          day: 1440,
          days: 1440,
          hari: 1440,
          w: 10080,
          week: 10080,
          weeks: 10080,
          mgg: 10080,
          minggu: 10080,
          mo: 43200,
          month: 43200,
          months: 43200,
          bln: 43200,
          bulan: 43200,
          yr: 525600,
          year: 525600,
          years: 525600,
          thn: 525600,
          tahun: 525600,
        };
        const minutes = Number(relative[1]) * (units[relative[2].toLowerCase()] ?? NaN);
        if (Number.isFinite(minutes) && minutes <= 100 * 525600) {
          return { appliedAt: new Date(Date.now() - minutes * 60_000).toISOString(), appliedAtApproximate: true };
        }
      }
      const match =
        label.match(/^(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?$/i) ??
        label.match(/^([a-z]+)\s+(\d{1,2})(?:,?\s+(\d{4}))?$/i);
      if (!match) continue;
      const [day, rawMonth] = /^\d/.test(match[1]) ? [Number(match[1]), match[2]] : [Number(match[2]), match[1]];
      const abbreviation = rawMonth.slice(0, 3).toLowerCase();
      const month = months.indexOf(aliases[abbreviation] ?? abbreviation);
      if (month < 0) continue;
      const now = new Date();
      let year = match[3] ? Number(match[3]) : now.getFullYear();
      if (!match[3] && (month > now.getMonth() || (month === now.getMonth() && day > now.getDate()))) year--;
      const date = new Date(year, month, day, 12);
      if (date.getMonth() === month && date.getDate() === day) return { appliedAt: date.toISOString() };
    }
    return {};
  }
  function postingId(href: unknown): string | undefined {
    if (typeof href !== "string") return;
    try {
      const url = new URL(href, location.origin);
      if (/(^|\.)linkedin\.com$/i.test(url.hostname)) {
        return url.pathname.match(/^\/jobs\/view\/(?:[^/]+-)?(\d{1,24})\/?$/i)?.[1];
      }
    } catch {
      // Ignore malformed links.
    }
    return undefined;
  }
  function addJob(element: HTMLElement, id: string | undefined, title?: string) {
    const cleanTitle = (value: string | undefined) =>
      value?.replace(/\s*\((?:pekerjaan terverifikasi|verified job)\)\s*$/i, "").trim();
    const jobTitle = cleanTitle(title ?? linesOf(element)[0]);
    if (!id || !jobTitle || jobs.has(id)) return;

    const cell = element.closest("td, [role='cell'], [role='gridcell']");
    let companyLine: string | undefined;
    let jobLocation: string | undefined;
    let applied: ReturnType<typeof readAppliedAt> = {};
    for (
      let node: HTMLElement | null = element, depth = 0;
      node && node !== root && depth < 6;
      node = node.parentElement, depth++
    ) {
      const postingIds = new Set(
        [...node.querySelectorAll<HTMLAnchorElement>(jobLinkSelector)]
          .map((link) => postingId(link.href))
          .filter(Boolean),
      );
      if (postingIds.size > 1) break;
      const lines = linesOf(node);
      const titleIndex = lines.findIndex((line) => cleanTitle(line) === jobTitle);
      const remaining = titleIndex < 0 ? [] : lines.slice(titleIndex + 1);
      if (titleIndex >= 0 && !applied.appliedAt) applied = readAppliedAt(node, titleIndex);
      const next = remaining.find((line) => cleanTitle(line) !== jobTitle);
      if (next && !/^(?:posted|diposting|dibagikan|applied|dilamar|add (?:a )?note|tambahkan catatan)\b/i.test(next)) {
        companyLine ||= next;
      }
      const locationField = node.querySelector<HTMLElement>('[data-test-job-location], [data-testid="job-location"]');
      if (locationField?.getClientRects().length) jobLocation ||= linesOf(locationField).join(", ");
      if (node === cell) break;
    }
    if (!companyLine) return;
    const [companyName, ...place] = companyLine.split(/\s*[·•]\s*/);
    if (!companyName || cleanTitle(companyName)!.toLowerCase() === jobTitle.toLowerCase()) return;
    jobs.set(id, {
      id,
      jobTitle: jobTitle.slice(0, 200),
      companyName: companyName.slice(0, 200),
      location: (jobLocation || place.join(" · ")).slice(0, 200),
      ...applied,
    });
  }
  const jobLinks = [...root.querySelectorAll<HTMLAnchorElement>(jobLinkSelector)].filter(
    (link) => link.getClientRects().length,
  );
  for (const link of jobLinks) addJob(link, postingId(link.href));

  // The tracker can render job details with a navigation action instead of an
  // href. Read the destination already bound to the rendered title.
  for (const paragraph of root.querySelectorAll<HTMLElement>("p")) {
    const fiberKey = Object.keys(paragraph).find((key) => key.startsWith("__reactFiber$"));
    if (!fiberKey || !paragraph.getClientRects().length) continue;
    const fiberOf = paragraph as unknown as Record<string, Fiber | undefined>;
    for (let fiber = fiberOf[fiberKey], depth = 0; fiber && depth < 20; fiber = fiber.return, depth++) {
      const props = fiber.memoizedProps;
      if (props?.viewTrackingSpecs?.viewName !== "opportunity-tracker-job-details" || !Array.isArray(props.triggers))
        continue;
      for (const trigger of props.triggers) {
        for (const action of trigger.action?.actions ?? []) {
          const id = postingId(action.value?.content?.url?.urlValue?.url);
          if (id) {
            const visibleText = paragraph
              .querySelector<HTMLElement>(":scope > [aria-hidden='true']")
              ?.innerText?.trim();
            addJob(paragraph, id, visibleText || undefined);
          }
        }
      }
      break;
    }
  }
  if (jobs.size) return [...jobs.values()];
  if (jobLinks.length) return null;
  const emptyPattern =
    stage === "clicked_apply"
      ? /^(?:clicked apply|diklik lamar)\s*[·•]\s*0$/i
      : /^(?:applied|dilamar)\s*[·•]\s*0$|^(?:no (?:applied jobs|applications) yet|you haven.t applied to any jobs yet|belum ada (?:pekerjaan yang dilamar|lamaran)|anda belum melamar pekerjaan apa pun)[.!]?$/i;
  const empty = linesOf(root).some((line) => emptyPattern.test(line));
  return empty ? [] : null;
}

// Turns the jobs read from one Job Tracker list into rows for the sync.
export function linkedInRows(payload: { stage: unknown; jobs: RawObject[] }): SourceRow[] {
  if (payload.stage !== "applied" && payload.stage !== "clicked_apply") return [];
  return payload.jobs.flatMap((job) => {
    if (!/^\d{1,24}$/.test(String(job?.id ?? ""))) return [];
    return [
      {
        jobTitle: job.jobTitle,
        companyName: job.companyName,
        location: job.location,
        externalId: String(job.id),
        jobUrl: "https://www.linkedin.com/jobs/view/" + String(job.id) + "/",
        appliedAt: payload.stage === "applied" ? job.appliedAt : undefined,
        appliedAtApproximate: payload.stage === "applied" && job.appliedAtApproximate === true,
        status: payload.stage === "clicked_apply" ? "CLICKED_APPLY" : "APPLIED",
      },
    ];
  });
}
