// Observe the My jobs requests Indeed already makes in this tab.

// The parts of Indeed's My jobs API that are read. Values come from the page and are only checked where
// the code tests them.
type StatusEntry = { status?: unknown; timestamp?: number };
type AppStatusJob = {
  jobKey?: unknown;
  statuses?: { selfReportedStatus?: StatusEntry; candidateStatus?: StatusEntry };
  applyTime?: number;
  jobExpired?: unknown;
  jobUrl?: unknown;
  indeedApplyable?: unknown;
  hasIaAppId?: unknown;
  applicationStatus?: unknown;
  jobTitle?: unknown;
  company?: { name?: unknown };
  location?: unknown;
} | null;
type ApiReply = { success?: unknown; body?: { appStatusJobs?: unknown } } | null;
type StatusUpdate = {
  statuses?: { selfReportedStatus?: StatusEntry };
  prevAppStatusSource?: unknown;
  newAppStatusSource?: unknown;
  newAppStatusState?: unknown;
} | null;
/** A request worth reading: the applied jobs list, or a status change of one job. */
type Target = { list?: true; jobKey?: string };

(() => {
  function jobRequest(rawUrl: unknown, method: string): Target | undefined {
    try {
      const url = new URL(rawUrl as string | URL, location.href);
      if (url.origin !== location.origin) return;
      const verb = method.toUpperCase();
      if (verb === "GET" && url.pathname === "/api/v1/appStatusJobs" && url.searchParams.get("type") !== "SAVED") {
        return { list: true };
      }
      if (verb === "PATCH") {
        const key = url.pathname.match(/^\/api\/v1\/savedJobs\/([a-f0-9]{16})\/?$/i)?.[1];
        if (key) return { jobKey: key.toLowerCase() };
      }
    } catch {
      // Ignore unrelated or malformed requests.
    }
  }

  function publishList(data: ApiReply) {
    if (data?.success !== true || !Array.isArray(data.body?.appStatusJobs)) return;
    const jobs = (data.body.appStatusJobs as AppStatusJob[]).flatMap((row) => {
      if (typeof row?.jobKey !== "string" || !/^[a-f0-9]{16}$/i.test(row.jobKey)) return [];
      const reported = row.statuses?.selfReportedStatus;
      const cleared = reported?.status === "UNSET";
      const explicitReset =
        cleared && Number.isFinite(row.applyTime) && (reported.timestamp as number) > (row.applyTime as number);
      const status = explicitReset ? row.statuses?.candidateStatus?.status : cleared ? "APPLIED" : reported?.status;
      return [
        {
          jobKey: row.jobKey.toLowerCase(),
          ...(typeof row.jobExpired === "boolean" ? { jobClosed: row.jobExpired } : {}),
          jobUrl: typeof row.jobUrl === "string" ? row.jobUrl.slice(0, 1000) : "",
          status: typeof status === "string" ? status.slice(0, 50) : "",
          explicitReset,
          applyTime: Number.isFinite(row.applyTime) ? row.applyTime : null,
          isSubmitted:
            row.indeedApplyable === true && row.hasIaAppId === true && row.applicationStatus === "DELIVERY_SUCCESS",
          timestamp: Number.isFinite(reported?.timestamp) ? reported?.timestamp : 0,
          jobTitle: typeof row.jobTitle === "string" ? row.jobTitle.trim().slice(0, 200) : "",
          companyName: typeof row.company?.name === "string" ? row.company.name.trim().slice(0, 200) : "",
          location: typeof row.location === "string" ? row.location.trim().slice(0, 200) : "",
        },
      ];
    });
    window.postMessage({ type: "applytrack:indeed-myjobs", jobs }, location.origin);
  }

  function publishUpdate(data: ApiReply, jobKey: string | undefined, rawBody: unknown) {
    if (data?.success !== true || typeof rawBody !== "string") return;
    let body: StatusUpdate;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return;
    }
    const reported = body?.statuses?.selfReportedStatus;
    const explicitReset =
      reported?.status === "UNSET" &&
      body?.prevAppStatusSource === "SELF_REPORTED" &&
      body?.newAppStatusSource === "CANDIDATE";
    const selfReported = body?.newAppStatusSource === "SELF_REPORTED" && reported?.status === body.newAppStatusState;
    const status = body?.newAppStatusState;
    if ((!explicitReset && !selfReported) || typeof status !== "string" || !/^[A-Z_]{1,50}$/.test(status)) return;
    window.postMessage(
      {
        type: "applytrack:indeed-myjobs-updated",
        job: {
          jobKey,
          status,
          explicitReset,
          timestamp: Number.isFinite(reported?.timestamp) ? reported?.timestamp : Date.now(),
        },
      },
      location.origin,
    );
  }

  const fetch = window.fetch;
  window.fetch = function (this: Window, ...args: Parameters<typeof fetch>) {
    const [input, init] = args;
    const request = input instanceof Request ? input : null;
    const target = jobRequest(request?.url ?? input, init?.method ?? request?.method ?? "GET");
    let body: unknown = init?.body;
    if (target?.jobKey && body == null && request) {
      try {
        body = request
          .clone()
          .text()
          .catch(() => null);
      } catch {
        /* Already consumed. */
      }
    }
    const response = fetch.apply(this, args);
    if (target) {
      void response
        .then(async (res) => {
          if (!res.ok) return;
          const data = await res.clone().json();
          if (target.list) publishList(data);
          else publishUpdate(data, target.jobKey, await body);
        })
        .catch(() => {});
    }
    return response;
  };

  const observed = new WeakMap<XMLHttpRequest, Target | undefined>();
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (
    this: XMLHttpRequest,
    ...args: [method: string, url: string | URL, ...rest: unknown[]]
  ) {
    const result = open.apply(this, args as unknown as Parameters<typeof open>);
    observed.set(this, jobRequest(args[1], args[0]));
    return result;
  };
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const target = observed.get(this);
    if (target) {
      this.addEventListener(
        "load",
        () => {
          if (this.status !== 200) return;
          try {
            const data = this.responseType === "json" ? this.response : JSON.parse(this.responseText);
            if (target.list) publishList(data);
            else publishUpdate(data, target.jobKey, body);
          } catch {
            // A response without a job list does not contain status updates.
          }
        },
        { once: true },
      );
    }
    return send.apply(this, arguments as unknown as Parameters<typeof send>);
  };
})();
