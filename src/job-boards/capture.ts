/** The job details read from the page in a tab, before the capture panel shows them. */
export type JobPage = {
  jobTitle?: string;
  companyName?: string;
  location?: string;
  platform?: string;
  employmentType?: string;
  salary?: string;
  jobUrl?: string;
};

// The parts of a schema.org JobPosting (JSON-LD) that are read. Every value comes from the page.
type Named = { name?: unknown }; // or a plain name
type Place = { address?: string | { addressLocality?: unknown; addressRegion?: unknown; addressCountry?: Named } };
type Pay = { value?: unknown; minValue?: unknown; maxValue?: unknown; unitText?: unknown }; // or a bare number
type JobPostingLd = {
  title?: unknown;
  hiringOrganization?: Named;
  jobLocation?: Place | Place[];
  jobLocationType?: unknown;
  employmentType?: unknown;
  baseSalary?: { currency?: unknown; value?: Pay };
};
type GlintsCard = { id: string; link: HTMLAnchorElement; card: Element; title: string };

// Injected into the active tab, so everything it uses stays inside the function.
export function readJobPage(): JobPage {
  const compact = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
  const meta = (name: string) =>
    compact(document.querySelector<HTMLMetaElement>('meta[property="' + name + '"]')?.content);
  let scope: ParentNode = document;
  const text = (selector: string) => compact(scope.querySelector(selector)?.textContent);

  function findPosting(nodes: unknown[]): JobPostingLd | undefined {
    for (const node of nodes) {
      if (!node || typeof node !== "object") continue;
      if (Array.isArray(node)) {
        const found = findPosting(node);
        if (found) return found;
      } else {
        const entry = node as Record<string, unknown>;
        if ([entry["@type"]].flat().includes("JobPosting")) return entry;
        if (Array.isArray(entry["@graph"])) {
          const found = findPosting(entry["@graph"]);
          if (found) return found;
        }
      }
    }
    return undefined;
  }

  let posting: JobPostingLd | undefined;
  for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      posting = findPosting([JSON.parse(script.textContent as string)]);
      if (posting) break;
    } catch {
      // Some pages contain a malformed structured-data block.
    }
  }

  const host = location.hostname;
  // This function is injected, so it cannot use the board registry. Its host list is also wider on purpose:
  // the capture panel reads any job page, including sites ApplyTrack does not sync.
  const platforms: [RegExp, string, string][] = [
    [/(^|\.)linkedin\.com$/, "LinkedIn", ".job-details-jobs-unified-top-card__company-name"],
    [/(^|\.)indeed\.com$/, "Indeed", '[data-testid="inlineHeader-companyName"]'],
    [/(^|\.)jobstreet\.com$/, "JobStreet", '[data-automation="advertiser-name"]'],
    [/(^|\.)glints\.com$/, "Glints", '[data-testid="company-name"], main a[href*="/companies/"]'],
    [/(^|\.)kalibrr\.(com|id)$/, "Kalibrr", '.company-name, main a[href*="/c/"]'],
  ];
  const [, platform, companySelector] = platforms.find(([match]) => match.test(host)) ?? [];
  let jobUrl = location.href;
  const selected = new URLSearchParams(location.search);
  let glintsScope: Element | undefined;
  let glintsTitle = "";
  let glintsCompany = "";
  let glintsLocation = "";
  let glintsType = "";
  const isGlintsList =
    platform === "Glints" &&
    /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/){0,2}(?:opportunities\/)?jobs(?:\/|$)/i.test(location.pathname) &&
    !/\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\/|$)/i.test(location.pathname);
  if (isGlintsList) {
    const uuidPattern =
      /^\/(?:id\/jobs\/|id\/opportunities\/jobs\/(?:[^/]+\/)?)([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;
    const visible = (node: Element) =>
      node.getClientRects().length > 0 && !node.closest('[aria-hidden="true"], [hidden]');
    const jobLinkSelector = 'a[href*="/id/jobs/"], a[href*="/id/opportunities/jobs/"]';
    const jobId = (anchor: HTMLAnchorElement) =>
      anchor.origin === location.origin ? anchor.pathname.match(uuidPattern)?.[1]?.toLowerCase() : undefined;
    const links = [...document.querySelectorAll<HTMLAnchorElement>(jobLinkSelector)].filter(visible);
    const companySelector = '[data-testid="company-name"], a[href*="/companies/"]';
    const companyName = (node: ParentNode) => compact(node.querySelector(companySelector)?.textContent);
    const cards: GlintsCard[] = [];
    for (const link of links) {
      const id = jobId(link);
      if (!id) continue;
      let card: Element = link;
      for (let depth = 0; depth < 5 && card.parentElement; depth++) {
        const parent = card.parentElement;
        const ids = [...parent.querySelectorAll<HTMLAnchorElement>(jobLinkSelector)].map(jobId).filter(Boolean);
        if (new Set(ids).size > 1) break;
        card = parent;
        if (/^(ARTICLE|LI)$/.test(card.tagName) || /card/i.test(card.getAttribute("data-testid") ?? "")) break;
      }
      const title =
        compact(card.querySelector('[data-testid*="title"], [role="heading"], h1, h2, h3, h4')?.textContent) ||
        compact(link.textContent);
      if (title && !cards.some((entry) => entry.id === id)) cards.push({ id, link, card, title });
    }
    // An SVG element's className is an object, so read its baseVal.
    const classText = (node: Element) => {
      const value: unknown = node.className;
      return String((value as { baseVal?: unknown } | undefined)?.baseVal ?? value ?? "");
    };
    const activeCard = (card: GlintsCard) =>
      card.link.getAttribute("aria-current") === "true" ||
      card.link.getAttribute("aria-selected") === "true" ||
      card.card.getAttribute("aria-current") === "true" ||
      card.card.getAttribute("aria-selected") === "true" ||
      card.card.getAttribute("data-state") === "selected" ||
      /(?:^|\s)(?:active|selected)(?:\s|$)/i.test(classText(card.card));
    let chosen = cards.filter(activeCard);
    let detailScope: Element | undefined;
    const applyButtons = [...document.querySelectorAll("button, a, [role=button]")]
      .filter(visible)
      .filter((node) =>
        [compact(node.textContent), compact(node.getAttribute("aria-label"))].some((label) =>
          /^(?:apply(?: now)?|lamar(?: cepat)?)$/i.test(label),
        ),
      );
    if (applyButtons.length === 1) {
      for (
        let parent = applyButtons[0].parentElement, depth = 0;
        parent && depth < 8;
        parent = parent.parentElement, depth++
      ) {
        if (
          parent.querySelector('h1, h2, h3, [role="heading"], [data-testid*="title"]') &&
          parent.querySelector('a[href*="/companies/"]')
        ) {
          detailScope = parent;
          break;
        }
      }
    }
    const detailHeading =
      (detailScope &&
        [...detailScope.querySelectorAll('h1, h2, h3, [role="heading"], [data-testid*="title"]')]
          .filter(visible)
          .map((node) => compact(node.textContent))
          .find(Boolean)) ||
      "";
    const detailCompany = detailScope && companyName(detailScope);
    const matchesDetail = ({ card, title }: GlintsCard) =>
      title === detailHeading && (!detailCompany || !companyName(card) || companyName(card) === detailCompany);
    if (chosen.length === 1 && detailHeading && !matchesDetail(chosen[0])) chosen = [];
    if (chosen.length !== 1 && detailHeading) {
      const matched = cards.filter(matchesDetail);
      if (matched.length === 1) chosen = matched;
    }
    posting = undefined;
    jobUrl = "";
    if (chosen.length === 1) {
      const card = chosen[0];
      glintsScope = card.card;
      scope = glintsScope;
      glintsTitle = card.title;
      glintsCompany = detailCompany || companyName(card.card);
      glintsLocation = compact(card.card.querySelector('[data-testid*="location"], [class*="location"]')?.textContent);
      glintsType = compact(
        card.card.querySelector(
          '[data-testid*="employment"], [data-testid*="job-type"], [class*="employment"], [class*="job-type"]',
        )?.textContent,
      );
      jobUrl = location.origin + "/id/jobs/" + card.id;
    } else if (detailScope) {
      glintsScope = detailScope;
      scope = detailScope;
      glintsTitle = detailHeading;
      glintsCompany = detailCompany ?? "";
      glintsLocation = compact(
        detailScope.querySelector('[data-testid*="location"], [class*="location"]')?.textContent,
      );
      glintsType = compact(
        detailScope.querySelector(
          '[data-testid*="employment"], [data-testid*="job-type"], [class*="employment"], [class*="job-type"]',
        )?.textContent,
      );
      const detailIds = new Set(
        [...detailScope.querySelectorAll<HTMLAnchorElement>(jobLinkSelector)].map(jobId).filter(Boolean),
      );
      if (detailIds.size === 1) jobUrl = location.origin + "/id/jobs/" + [...detailIds][0];
    }
  }
  if (platform === "JobStreet" && !/^\/(?:id\/)?job\/\d+\/?$/.test(location.pathname)) {
    const titleSelector = '[data-automation="job-detail-title"]';
    const titles = [...document.querySelectorAll(titleSelector)].filter((title) => title.getClientRects().length);
    if (titles.length !== 1) {
      return { platform };
    }
    const title = titles[0];
    const dialog = title.closest('dialog, [role="dialog"], [aria-modal="true"]');
    let container = (dialog ?? title.parentElement) as Element;
    if (!dialog) {
      for (let parent: Element | null = container; parent && parent !== document.body; parent = parent.parentElement) {
        if (parent.querySelectorAll(titleSelector).length > 1) break;
        if (parent.querySelector(companySelector as string)) {
          container = parent;
          break;
        }
      }
    }
    scope = container;
    const jobLink = [...scope.querySelectorAll<HTMLAnchorElement>('a[href*="/job/"]')]
      .map((link) => new URL(link.href))
      .filter((url) => url.origin === location.origin)
      .map((url) => url.pathname.match(/^\/(?:id\/)?job\/(\d+)\/?$/)?.[1])
      .filter(Boolean);
    const ids = [...new Set(jobLink)];
    const selectedJobId = selected.get("jobId");
    const id = /^\d+$/.test(selectedJobId ?? "") ? selectedJobId : ids.length === 1 ? ids[0] : "";
    jobUrl = id ? location.origin + "/id/job/" + id : "";
    posting = undefined;
  } else if (platform === "Indeed" && /^[a-f0-9]{16}$/i.test(selected.get("vjk") ?? "")) {
    jobUrl = location.origin + "/viewjob?jk=" + selected.get("vjk");
  }
  const addresses = [posting?.jobLocation]
    .flat()
    .map((place) => {
      const address = place?.address;
      if (typeof address === "string") return compact(address);
      const parts = [address?.addressLocality, address?.addressRegion].map(compact).filter(Boolean);
      return [...new Set(parts)].join(", ") || compact(address?.addressCountry?.name ?? address?.addressCountry);
    })
    .filter(Boolean);
  const salary = posting?.baseSalary;
  const pay = salary?.value;
  const amount = typeof pay === "number" ? pay : pay?.value;
  const range = [pay?.minValue, pay?.maxValue].filter(
    (number): number is number => Number.isFinite(number) && (number as number) > 0,
  );
  const structuredSalary = typeof amount === "number" && amount > 0 ? String(amount) : range.join(" – ");
  const rawEmploymentType =
    [posting?.employmentType].flat().map(compact).filter(Boolean).join(", ") ||
    glintsType ||
    (isGlintsList && !glintsScope
      ? ""
      : text(
          '[data-automation="job-detail-work-type"], [data-testid="jobsearch-JobDescriptionSection-sectionItem-job-type"]',
        ));
  const glintsEmploymentTypes: Partial<Record<string, string>> = {
    FULL_TIME: "Full-time",
    PART_TIME: "Part-time",
    CONTRACT: "Contract",
    CONTRACTOR: "Contract",
    INTERNSHIP: "Internship",
    PROJECT_BASED: "Freelance",
  };
  const employmentType =
    platform === "Glints"
      ? rawEmploymentType
          .split(/\s*,\s*/)
          .map((value) => glintsEmploymentTypes[value.toUpperCase()] ?? value)
          .join(", ")
      : rawEmploymentType;
  const visibleSalary =
    isGlintsList && !glintsScope
      ? ""
      : text(
          '[data-automation="job-detail-salary"], [data-testid="jobsearch-JobDescriptionSection-sectionItem-salary"]',
        );
  return {
    jobTitle: (
      compact(posting?.title) ||
      glintsTitle ||
      (isGlintsList
        ? ""
        : text('[data-automation="job-detail-title"]') || text("h1") || (scope === document ? meta("og:title") : ""))
    ).slice(0, 200),
    companyName: (
      compact(posting?.hiringOrganization?.name ?? posting?.hiringOrganization) ||
      glintsCompany ||
      (companySelector && !(isGlintsList && !glintsScope) ? text(companySelector) : "")
    ).slice(0, 200),
    location: (
      [...new Set(addresses)].join(" · ") ||
      glintsLocation ||
      (isGlintsList && !glintsScope
        ? ""
        : text(
            '[data-automation="job-detail-location"], [data-testid="job-location"], [data-test-job-location], .topcard__flavor--bullet, [data-testid="jobsearch-JobInfoHeader-companyLocation"]',
          )) ||
      (posting?.jobLocationType === "TELECOMMUTE" ? "Remote" : "")
    ).slice(0, 200),
    platform: platform ?? host.slice(0, 100),
    employmentType: employmentType.slice(0, 100),
    salary: (
      (structuredSalary &&
        [compact(salary?.currency), structuredSalary, compact(pay?.unitText)].filter(Boolean).join(" ")) ||
      (/\d/.test(visibleSalary) ? visibleSalary : "")
    ).slice(0, 100),
    jobUrl: jobUrl.slice(0, 2000),
  };
}
