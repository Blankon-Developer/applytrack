// Mirror status changes made by the user in Indeed My jobs.

/**
 * A My jobs row as indeed-myjobs-page.ts posts it. Only jobKey and status are checked on arrival; a missing
 * timestamp makes every comparison with it false.
 */
type MyJobsRow = {
  jobKey: string;
  status: string;
  timestamp: number;
  explicitReset?: unknown;
  isSubmitted?: unknown;
  jobTitle?: string;
  companyName?: string;
  location?: unknown;
  jobUrl?: unknown;
  jobClosed?: unknown;
  applyTime?: unknown;
};
type CardJob = { jobKey?: string; jobTitle: string; companyName: string };

(() => {
  const statusByLabel = new Map([
    ["interviewing", "INTERVIEW"],
    ["offer received", "OFFER"],
    ["hired", "ACCEPTED"],
    ["not selected by employer", "REJECTED"],
    ["no longer interested", "WITHDRAWN"],
  ]);
  const badgeStatus = new Map([
    ...statusByLabel,
    ["interview", "INTERVIEW"],
    ["offer", "OFFER"],
    ["not selected", "REJECTED"],
  ]);
  const reportedStatus = new Map([
    ["INTERVIEWING", "INTERVIEW"],
    ["INTERVIEW", "INTERVIEW"],
    ["OFFER", "OFFER"],
    ["OFFER_RECEIVED", "OFFER"],
    ["OFFERED", "OFFER"],
    ["HIRED", "ACCEPTED"],
    ["NOT_SELECTED_BY_EMPLOYER", "REJECTED"],
    ["NOT_SELECTED", "REJECTED"],
    ["REJECTED", "REJECTED"],
    ["NO_LONGER_INTERESTED", "WITHDRAWN"],
    ["WITHDRAWN", "WITHDRAWN"],
  ]);
  const updateLabel = /^update (?:your application |application )?status$/i;
  const controlSelector = "button, [role='button'], a, input[type='button']";
  const normalize = (value: string | null | undefined) => (value ?? "").trim().replace(/\s+/g, " ");
  const labels = (element: HTMLElement) =>
    [element.innerText, element.getAttribute("aria-label"), (element as HTMLInputElement).value].map(normalize);
  const isUpdateControl = (element: HTMLElement) => labels(element).some((text) => updateLabel.test(text));
  const lines = (element: HTMLElement) => (element.innerText ?? "").split(/\r?\n/).map(normalize).filter(Boolean);
  const visible = (element: Element) => element.getClientRects().length > 0;
  const isMyJobsList = () => /^\/(?:applied|interviews|archived)\/?$/i.test(location.pathname);
  const jobKeyPattern = /^[a-f0-9]{16}$/i;
  const statusFor = (row: MyJobsRow) =>
    row.explicitReset === true && row.status === "APPLIED" ? "APPLIED" : reportedStatus.get(row.status);
  function syncFields(row: MyJobsRow) {
    const verified = row.isSubmitted === true && row.jobTitle && row.companyName;
    return {
      jobKey: row.jobKey,
      jobUrl: row.jobUrl,
      ...(typeof row.jobClosed === "boolean" ? { jobClosed: row.jobClosed } : {}),
      explicitReset: row.explicitReset === true,
      ...(row.explicitReset === true && Number.isFinite(row.timestamp) && row.timestamp > 0
        ? { confirmedAt: row.timestamp }
        : {}),
      ...(verified
        ? {
            importMissing: true,
            jobTitle: row.jobTitle,
            companyName: row.companyName,
            location: row.location,
            appliedAt: Number.isFinite(row.applyTime) ? row.applyTime : undefined,
          }
        : {}),
    };
  }
  let listSnapshot: { pathname: string; rows: MyJobsRow[] } | undefined;
  // A successful write can arrive without another list request.
  const confirmedUpdates = new Map<string, MyJobsRow>();

  function readJobKey(card: Element): string | undefined {
    const identityAttributes = ["data-jk", "data-jobkey", "data-job-key"];
    for (const element of [card, ...card.querySelectorAll("[data-jk], [data-jobkey], [data-job-key]")]) {
      for (const attr of identityAttributes) {
        const value = element.getAttribute(attr);
        if (value && jobKeyPattern.test(value)) return value.toLowerCase();
      }
    }
    for (const link of card.querySelectorAll<HTMLAnchorElement>("a[href*='jk=']")) {
      let url: URL;
      try {
        url = new URL(link.href, location.origin);
      } catch {
        continue;
      }
      if (!/(^|\.)indeed\.com$/i.test(url.hostname) || !/^\/(?:viewjob|rc\/clk)\/?$/i.test(url.pathname)) continue;
      const key = url.searchParams.get("jk") ?? url.searchParams.get("vjk");
      if (key && jobKeyPattern.test(key)) return key.toLowerCase();
    }
  }

  function readCard(button: Element): { status: string | undefined; job: CardJob } | undefined {
    for (let card = button.parentElement; card && card !== document.body; card = card.parentElement) {
      const controls = [...card.querySelectorAll<HTMLElement>(controlSelector)];
      if (controls.filter((element) => visible(element) && isUpdateControl(element)).length > 1) return;
      const text = lines(card);
      const badgeIndexes = text.flatMap((line, index) =>
        /^applied$/i.test(line) || badgeStatus.has(line.toLowerCase()) ? [index] : [],
      );
      if (badgeIndexes.length > 1) return;
      const [badgeIndex = -1] = badgeIndexes;
      const title = normalize(
        card.querySelector<HTMLElement>("h2, h3, h4, [role='heading'], [data-testid*='job-title'], a[href*='/viewjob']")
          ?.innerText,
      );
      const titleIndex = title ? text.indexOf(title) : badgeIndex < 0 ? -1 : badgeIndex + 1;
      const company = text[titleIndex + 1];
      if (
        badgeIndex < 0 ||
        titleIndex <= badgeIndex ||
        !company ||
        !text[titleIndex] ||
        updateLabel.test(company) ||
        updateLabel.test(text[titleIndex]) ||
        /^applied\b/i.test(company)
      )
        continue;
      return {
        status: badgeStatus.get(text[badgeIndex].toLowerCase()),
        job: { jobKey: readJobKey(card), jobTitle: text[titleIndex].slice(0, 200), companyName: company.slice(0, 200) },
      };
    }
  }

  type JobIdentity = { jobKey?: unknown; jobTitle?: unknown; companyName?: unknown };
  const sameJob = (a: JobIdentity, b: JobIdentity) =>
    a.jobKey && b.jobKey ? a.jobKey === b.jobKey : a.jobTitle === b.jobTitle && a.companyName === b.companyName;

  function readVisibleStatus(row: MyJobsRow, rows: MyJobsRow[]): string | undefined {
    const title = normalize(row.jobTitle);
    const company = normalize(row.companyName);
    if (
      !title ||
      !company ||
      rows.filter((other) => normalize(other.jobTitle) === title && normalize(other.companyName) === company).length !==
        1
    )
      return;

    const statuses = new Set<string>();
    const headings = "h2, h3, h4, a, [role='heading'], [data-testid*='job-title']";
    for (const element of document.querySelectorAll<HTMLElement>(headings)) {
      if (normalize(element.innerText) !== title || !visible(element)) continue;
      for (let card = element.parentElement; card && card !== document.body; card = card.parentElement) {
        const text = lines(card);
        const titleIndex = text.indexOf(title);
        const badges = text.filter((line) => /^applied$/i.test(line) || badgeStatus.has(line.toLowerCase()));
        if (badges.length > 1) break;
        if (titleIndex < 0 || !text.slice(titleIndex + 1).includes(company) || !badges.length) continue;
        const status = badgeStatus.get(badges[0].toLowerCase());
        if (status) statuses.add(status);
        break;
      }
    }
    if (statuses.size === 1) return [...statuses][0];
  }

  function submitStatus(job: Record<string, unknown>, status: string) {
    void (async () => {
      try {
        if (!chrome.runtime?.id) return;
        const result = await chrome.runtime.sendMessage({ type: "APPLYTRACK_INDEED_STATUS", job: { ...job, status } });
        if (result?.error) console.warn("ApplyTrack Indeed status:", result.error);
      } catch (error) {
        if (!/extension context invalidated/i.test((error as Error | undefined)?.message ?? "")) {
          console.warn("ApplyTrack could not send the Indeed status update.", error);
        }
      }
    })();
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== location.origin || !isMyJobsList()) return;
    if (event.data?.type === "applytrack:indeed-myjobs-updated") {
      const row: MyJobsRow = event.data.job;
      if (
        typeof row?.jobKey !== "string" ||
        !jobKeyPattern.test(row.jobKey) ||
        !Number.isFinite(row.timestamp) ||
        typeof row.status !== "string"
      )
        return;
      const previous = confirmedUpdates.get(row.jobKey);
      if (previous && previous.timestamp >= row.timestamp) return;
      const knownJob = listSnapshot?.rows.find((job) => job.jobKey === row.jobKey);
      const confirmed = { ...knownJob, ...row };
      confirmedUpdates.set(row.jobKey, confirmed);
      const status = statusFor(row);
      if (status) submitStatus(syncFields(confirmed), status);
      return;
    }
    if (event.data?.type !== "applytrack:indeed-myjobs" || !Array.isArray(event.data.jobs)) return;
    const rows: MyJobsRow[] = event.data.jobs.filter(
      (row: MyJobsRow | undefined) =>
        typeof row?.jobKey === "string" && jobKeyPattern.test(row.jobKey) && typeof row.status === "string",
    );
    for (const row of rows) {
      const confirmed = confirmedUpdates.get(row.jobKey);
      if (confirmed && typeof row.jobClosed === "boolean") confirmed.jobClosed = row.jobClosed;
    }
    const previous = new Map(
      (listSnapshot?.pathname === location.pathname ? listSnapshot.rows : []).map((row) => [
        row.jobKey,
        statusFor(row),
      ]),
    );
    listSnapshot = { pathname: location.pathname, rows };
    for (const row of rows) {
      const confirmed = confirmedUpdates.get(row.jobKey);
      if (confirmed && confirmed.timestamp >= row.timestamp) continue;
      const status = statusFor(row);
      if (!status) continue;
      if (previous.has(row.jobKey) && previous.get(row.jobKey) !== status) {
        submitStatus(syncFields(row), status);
      }
    }
  });

  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message?.type !== "APPLYTRACK_READ_INDEED_STATUSES" || !isMyJobsList()) return;
    const snapshot = listSnapshot?.pathname === location.pathname ? listSnapshot.rows : null;
    const byKey = new Map((snapshot ?? []).map((row) => [row.jobKey, row]));
    for (const [key, row] of confirmedUpdates) {
      const listed = byKey.get(key);
      if (!listed || row.timestamp >= listed.timestamp) byKey.set(key, row);
    }
    const rows = snapshot || byKey.size ? [...byKey.values()] : null;
    const unknownCodes = new Set<string>();
    let unknownStatuses = 0;
    const jobs: Record<string, unknown>[] = (rows ?? []).flatMap((row) => {
      const known = statusFor(row);
      const status =
        known && (row.explicitReset === true || row === confirmedUpdates.get(row.jobKey))
          ? known
          : (readVisibleStatus(row, rows ?? []) ?? known);
      if (!status && row.status !== "APPLIED") {
        unknownStatuses++;
        if (/^[A-Z_]{1,50}$/.test(row.status)) unknownCodes.add(row.status);
      }
      const baseline = !status && row.status === "APPLIED" && row.isSubmitted === true;
      if (!status && !baseline) return [];
      return [
        {
          ...syncFields(row),
          status: status ?? "APPLIED",
        },
      ];
    });
    if (!rows || unknownStatuses) {
      for (const element of document.querySelectorAll<HTMLElement>(controlSelector)) {
        if (!visible(element) || !isUpdateControl(element)) continue;
        const row = readCard(element);
        if (row?.status && !jobs.some((job) => sameJob(job, row.job))) {
          jobs.push({ ...row.job, status: row.status });
        }
      }
    }
    respond({
      jobs,
      listRead: rows !== null,
      total: rows?.length ?? 0,
      unknownStatuses,
      unknownCodes: [...unknownCodes].slice(0, 5),
    });
  });
})();
