const jobKeyPattern = /^[a-f0-9]{16}$/i;
const clean = (value) => typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, 100) : "";

function readRootProps(html) {
  const match = /window\._rootProps\s*=\s*\{/.exec(html);
  if (!match) return;
  const start = match.index + match[0].length - 1;
  let depth = 0;
  let quoted = false;
  for (let index = start; index < html.length; index++) {
    const char = html[index];
    if (quoted) {
      if (char === "\\") index++;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return JSON.parse(html.slice(start, index + 1));
  }
}

function formatSalary(model, header) {
  const label = clean(typeof model === "string" ? model : model?.formattedText ?? model?.label);
  if (label && /\d/.test(label)) return label;
  const currency = header?.salaryCurrency;
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) return "";
  const min = header.salaryMin;
  const max = header.salaryMax;
  const valid = (number) => Number.isFinite(number) && number > 0;
  const amounts = [...new Set([min, max].filter(valid))].sort((a, b) => a - b);
  if (!amounts.length) return "";
  const formatter = new Intl.NumberFormat(currency === "IDR" ? "id-ID" : "en", { style: "currency", currency });
  const prefix = valid(min) && !valid(max) ? "From " : valid(max) && !valid(min) ? "Up to " : "";
  const period = ({
    HOUR: "hour", HOURLY: "hour", DAY: "day", DAILY: "day", WEEK: "week", WEEKLY: "week",
    MONTH: "month", MONTHLY: "month", YEAR: "year", YEARLY: "year", ANNUAL: "year",
  })[
    clean(header.salaryType).toUpperCase()
  ];
  return prefix + amounts.map((amount) => formatter.format(amount)).join(" – ") + (period ? " / " + period : "");
}

export function readIndeedPostingDetails(html, expectedKey) {
  const page = readRootProps(html)?.preloadedVJData;
  const job = page?.jobInfoWrapperModel?.jobInfoModel;
  const summary = job?.structuredDataJobSummaryModel;
  const key = page?.jobKey ?? summary?.jobKey;
  if (typeof key !== "string" || key.toLowerCase() !== expectedKey || !job) return {};
  const section = job.jobDescriptionSectionModel?.jobDetailsSection;
  const types = [summary?.jobTypeAndShiftSectionApp?.jobType ?? section?.jobTypes ?? job.jobMetadataHeaderModel?.jobType]
    .flat().map((type) => clean(typeof type === "string" ? type : type?.label)).filter(Boolean);
  return {
    employmentType: clean([...new Set(types)].join(", ")),
    salary: clean(formatSalary(summary?.salary ?? section?.salaryInfoModel ?? page.salaryInfoModel, job.jobInfoHeaderModel)),
  };
}

function detailUrl(key, rawUrl) {
  try {
    const url = new URL(rawUrl);
    if (url.protocol === "https:" && !url.port && /^(?:id|www)\.indeed\.com$/.test(url.hostname) &&
      /^\/viewjob\/?$/.test(url.pathname) && url.searchParams.get("jk")?.toLowerCase() === key) {
      const language = url.searchParams.get("hl");
      return "https://" + url.hostname + "/viewjob?jk=" + key +
        (language && /^[a-z]{2}(?:-[a-z]{2})?$/i.test(language) ? "&hl=" + language : "");
    }
  } catch {
    // Some entries only provide a job key.
  }
  return "https://id.indeed.com/viewjob?jk=" + key;
}

async function fetchPosting(key, url, signal) {
  try {
    const response = await fetch(url, {
      credentials: "include", signal, redirect: "error",
    });
    if (response.ok) return readIndeedPostingDetails(await response.text(), key);
  } catch {
    // Unavailable or malformed postings do not block history sync.
  }
  return {};
}

export async function loadIndeedPostingDetails(jobs) {
  const details = new Map();
  const urls = new Map();
  for (const { jobKey, jobUrl } of jobs) {
    if (typeof jobKey !== "string" || !jobKeyPattern.test(jobKey)) continue;
    const key = jobKey.toLowerCase();
    urls.set(key, detailUrl(key, jobUrl));
  }
  const queue = urls.entries();
  const deadline = AbortSignal.timeout(12_000);
  await Promise.all(Array.from({ length: Math.min(urls.size, 4) }, async () => {
    for (const [key, url] of queue) {
      if (deadline.aborted) return;
      const fields = await fetchPosting(key, url, deadline);
      const alternate = url.startsWith("https://id.") ? "www" : "id";
      const fallback = fields.employmentType || fields.salary || deadline.aborted ? {}
        : await fetchPosting(key, "https://" + alternate + ".indeed.com/viewjob?jk=" + key, deadline);
      const result = { ...fallback, ...fields };
      if (result.employmentType || result.salary) details.set(key, result);
    }
  }));
  return details;
}
