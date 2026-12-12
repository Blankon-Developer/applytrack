// Observe submissions made by Kalibrr in the user's current tab.

// The parts of Kalibrr's job application reply that are read. Values come from the page.
type Named = { name?: unknown; code?: unknown } | null;
type KalibrrPosting = {
  id?: unknown;
  name?: unknown;
  slug?: unknown;
  tenure?: unknown;
  company?: Named;
  company_info?: Named;
  google_location?: { formatted_address?: unknown; raw_string?: unknown } | null;
  base_salary?: unknown;
  maximum_salary?: unknown;
  salary_currency?: unknown;
  salary_interval?: unknown;
  salary_shown?: unknown;
  application_end_date?: unknown;
  active?: unknown;
};
type KalibrrApplication = { job_id?: unknown; job?: KalibrrPosting; date_application_completed?: unknown } | null;

(() => {
  function submittedJobId(rawUrl: unknown, method: string) {
    try {
      const url = new URL(rawUrl as string | URL, location.href);
      if (url.origin !== location.origin || method.toUpperCase() !== "POST") return;
      return url.pathname.match(/^\/api\/candidate\/job_applications\/(\d{1,24})\/?$/)?.[1];
    } catch {
      return;
    }
  }

  function publish(row: KalibrrApplication, id: string) {
    const posting = row?.job;
    if (!row || String(row.job_id) !== id || !posting || String(posting.id) !== id) return;
    const completedAt =
      typeof row.date_application_completed === "string" ? Date.parse(row.date_application_completed) : NaN;
    if (!Number.isFinite(completedAt)) return;
    const clean = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 200) : "");
    const jobTitle = clean(posting.name);
    const companyName = clean(posting.company?.name) || clean(posting.company_info?.name);
    const companyCode = clean(posting.company?.code) || clean(posting.company_info?.code);
    const slug = clean(posting.slug);
    if (!jobTitle || !companyName || !companyCode || !slug) return;
    window.postMessage(
      {
        type: "applytrack:kalibrr-submitted",
        job: {
          id,
          jobTitle,
          companyName,
          companyCode,
          slug,
          appliedAt: new Date(completedAt).toISOString(),
          platformStatus: "Application Complete",
          location: clean(posting.google_location?.formatted_address) || clean(posting.google_location?.raw_string),
          tenure: clean(posting.tenure),
          baseSalary: typeof posting.base_salary === "number" ? posting.base_salary : undefined,
          maximumSalary: typeof posting.maximum_salary === "number" ? posting.maximum_salary : undefined,
          salaryCurrency: clean(posting.salary_currency),
          salaryInterval: clean(posting.salary_interval),
          salaryShown: posting.salary_shown === true,
          ...(() => {
            const endTime = Date.parse(posting.application_end_date as string);
            const deadlinePassed = Number.isFinite(endTime) && endTime < Date.now();
            const closed = posting.active === false || deadlinePassed;
            return {
              ...(typeof posting.active === "boolean" || deadlinePassed ? { jobClosed: closed } : {}),
              ...(closed && deadlinePassed ? { jobClosedAt: new Date(endTime).toISOString() } : {}),
            };
          })(),
        },
      },
      location.origin,
    );
  }

  const fetch = window.fetch;
  window.fetch = function (this: Window, input: RequestInfo | URL, init?: RequestInit) {
    const response = fetch.apply(this, arguments as unknown as Parameters<typeof fetch>);
    const request = input instanceof Request ? input : null;
    const id = submittedJobId(request?.url ?? input, init?.method ?? request?.method ?? "GET");
    if (id)
      void response
        .then((res) => {
          if (res.ok)
            return res
              .clone()
              .json()
              .then((row) => publish(row, id));
        })
        .catch(() => {});
    return response;
  };

  const open = XMLHttpRequest.prototype.open;
  const send = XMLHttpRequest.prototype.send;
  const ids = new WeakMap<XMLHttpRequest, string | undefined>();
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL) {
    const result = open.apply(this, arguments as unknown as Parameters<typeof open>);
    ids.set(this, submittedJobId(url, method));
    return result;
  };
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest) {
    const id = ids.get(this);
    if (id)
      this.addEventListener(
        "load",
        () => {
          if (this.status < 200 || this.status >= 300) return;
          try {
            publish(this.responseType === "json" ? this.response : JSON.parse(this.responseText), id);
          } catch {
            // The submission did not return application data.
          }
        },
        { once: true },
      );
    return send.apply(this, arguments as unknown as Parameters<typeof send>);
  };
})();
