// Confirming Glints submissions. Glints pages report only ids or a title, so the job details are read
// from the Glints API with the user's session, or from the page itself as a fallback.
import { readVault } from "../vault/storage.mjs";
import { findGlintsSubmittedApplication, findRecentGlintsApplication } from "../job-boards/readers.mjs";
import { hasAccess, platformForUrl, postingId } from "../job-boards/platforms.mjs";
import { activeSession, openData } from "./vault-session.mjs";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const recommendedJobs = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/){0,2}(?:opportunities\/)?jobs\/recommended(?:\/|$)/i;

// After a Glints application is submitted, finds its details in the Glints API, falling back to the page.
// Returns {} unless auto-capture is on and the details match the submitted job.
export async function loadGlintsSubmissionDetails(sender, message) {
  const id = message.jobId;
  const url = new URL(sender.url);
  if (
    platformForUrl(sender.url) !== "Glints" ||
    !recommendedJobs.test(url.pathname) ||
    typeof id !== "string" ||
    !uuid.test(id) ||
    typeof message.applicationId !== "string" ||
    !uuid.test(message.applicationId) ||
    typeof message.appliedAt !== "string" ||
    !Number.isFinite(Date.parse(message.appliedAt))
  )
    return {};
  try {
    const current = await activeSession();
    if (!(await hasAccess("Glints")) || !current) return {};
    const record = await readVault();
    if (!record) return {};
    const { data } = await openData(record);
    if (data.settings.autoCapture?.Glints !== true) return {};
    const details = await findGlintsSubmittedApplication(
      id.toLowerCase(),
      message.applicationId.toLowerCase(),
      new Date(message.appliedAt).toISOString(),
    );
    if (
      postingId("Glints", details?.jobUrl) === id.toLowerCase() &&
      details?.platform === "Glints" &&
      details.jobTitle &&
      details.companyName
    )
      return { details, sessionId: current.id };
    const target = { tabId: sender.tab.id, ...(sender.documentId ? { documentIds: [sender.documentId] } : {}) };
    const [entry] = await chrome.scripting.executeScript({
      target,
      func: readGlintsCaptureDetails,
      args: [id.toLowerCase(), "", "", new Date(message.appliedAt).toISOString(), true],
    });
    const fallback = entry?.result;
    return postingId("Glints", fallback?.jobUrl) === id.toLowerCase() &&
      fallback?.platform === "Glints" &&
      fallback.jobTitle &&
      fallback.companyName
      ? { details: fallback, sessionId: current.id }
      : {};
  } catch {
    return {};
  }
}

// After the Glints apply modal confirms a submission, finds the newest matching application in the API.
// The page only reports the title and company, so the message must be fresh and come from the job feed.
export async function loadGlintsModalDetails(sender, message) {
  const url = new URL(sender.url);
  if (
    !recommendedJobs.test(url.pathname) ||
    typeof message.jobTitle !== "string" ||
    typeof message.companyName !== "string" ||
    typeof message.observedAt !== "string" ||
    Math.abs(Date.now() - Date.parse(message.observedAt)) > 30_000
  )
    return {};
  const current = await activeSession();
  if (!current || !(await hasAccess("Glints"))) return {};
  const record = await readVault();
  if (!record) return {};
  const { data } = await openData(record);
  if (data.settings.autoCapture?.Glints !== true) return {};
  const details = await findRecentGlintsApplication(message.jobTitle, message.companyName, message.observedAt).catch(
    () => undefined,
  );
  return { details, sessionId: current.id };
}

// Injected into a Glints tab, so it must not use anything outside its own body.
export async function readGlintsCaptureDetails(jobId, title, company, appliedAt, requireApplied = false) {
  if (location.origin !== "https://glints.com") return {};
  const normalize = (value) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ").toLowerCase() : "");
  const recent = performance.getEntriesByType("resource").flatMap(({ name }) => {
    const url = new URL(name);
    const id = url.pathname.match(/^\/api\/v2\/job\/([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})$/i)?.[1];
    return url.origin === location.origin && id ? [id.toLowerCase()] : [];
  });
  const candidates = jobId ? [jobId] : [...new Set(recent.reverse())].slice(0, 6);
  const signal = AbortSignal.timeout(3000);
  const matches = (
    await Promise.all(
      candidates.map(async (id) => {
        try {
          let data;
          for (let attempt = 0; attempt < (requireApplied ? 3 : 1); attempt++) {
            const reply = await fetch("/api/v2/job/" + id, {
              credentials: "same-origin",
              redirect: "error",
              cache: "no-store",
              signal,
            });
            if (!reply.ok) return;
            ({ data } = await reply.json());
            if (data?.isApplied !== false || attempt === 2) break;
            await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
          }
          const companies = [data?.company?.displayName, data?.company?.name, data?.company?.brandName];
          if (
            data?.id?.toLowerCase() !== id ||
            (requireApplied && data.isApplied !== true) ||
            (title && normalize(data.title) !== normalize(title)) ||
            (company && !companies.some((name) => normalize(name) === normalize(company)))
          )
            return;
          return data;
        } catch {
          // The panel still shows fields read from the page.
        }
      }),
    )
  ).filter(Boolean);
  if (matches.length !== 1) return {};
  const job = matches[0];
  const places = [job.location, ...(Array.isArray(job.location?.parents) ? job.location.parents : [])];
  const place = (level) => places.find((entry) => entry?.level === level);
  const label = (entry) => entry?.name || entry?.formattedName || entry?.defaultName;
  const locationLabel =
    [...new Set([label(place(3)), label(place(2))].filter(Boolean))].join(", ") || label(job.location);
  const types = {
    FULL_TIME: "Full-time",
    PART_TIME: "Part-time",
    CONTRACT: "Contract",
    CONTRACTOR: "Contract",
    INTERNSHIP: "Internship",
    PROJECT_BASED: "Freelance",
  };
  const companyName = [job.company?.displayName, job.company?.name, job.company?.brandName]
    .find((name) => typeof name === "string" && name.trim())
    ?.trim()
    .slice(0, 200);
  const salaryRow = Array.isArray(job.salaries)
    ? job.salaries.find(
        (entry) =>
          /^[A-Z]{3}$/.test(entry?.CurrencyCode ?? "") &&
          [entry.minAmount, entry.maxAmount].some((value) => Number.isFinite(value) && value > 0),
      )
    : undefined;
  const salaryValues = salaryRow
    ? [salaryRow.minAmount, salaryRow.maxAmount].filter((value) => Number.isFinite(value) && value > 0)
    : [];
  const salary =
    job.shouldShowSalary === true && salaryRow
      ? [salaryRow.CurrencyCode, [...new Set(salaryValues)].sort((a, b) => a - b).join(" – ")].filter(Boolean).join(" ")
      : undefined;
  return {
    jobTitle: typeof job.title === "string" ? job.title.trim().slice(0, 200) : "",
    ...(companyName ? { companyName } : {}),
    platform: "Glints",
    ...(appliedAt ? { appliedAt } : {}),
    ...(typeof locationLabel === "string" && locationLabel ? { location: locationLabel.slice(0, 200) } : {}),
    ...(Object.hasOwn(types, job.type) ? { employmentType: types[job.type] } : {}),
    ...(job.shouldShowSalary === false ? { salary: "" } : salary ? { salary } : {}),
    jobUrl: "https://glints.com/id/jobs/" + job.id.toLowerCase(),
  };
}
