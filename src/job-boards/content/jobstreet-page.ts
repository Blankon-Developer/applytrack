// Observe responses JobStreet already loads in its signed-in tab.

// The parts of JobStreet's GraphQL responses that are read. Values come from the page.
type Labelled = { label?: unknown } | null;
type SeekDate = { dateTimeUtc?: unknown } | null;
type AppliedJobNode = {
  isExternal?: unknown;
  applicationRequestId?: unknown;
  isActive?: unknown;
  appliedAt?: SeekDate;
  events?: unknown;
  job?: {
    id?: string;
    title?: unknown;
    advertiser?: { name?: unknown } | null;
    location?: Labelled;
    salary?: Labelled;
    workTypes?: Labelled;
  };
} | null;
type AppliedJobsReply = {
  errors?: unknown[];
  data?: { viewer?: { appliedJobs?: { edges?: unknown } } };
} | null;
type JobDetailsReply = {
  errors?: unknown[];
  data?: {
    jobDetails?: { job?: { id?: unknown; workTypes?: Labelled; salary?: Labelled; location?: Labelled } };
    submitApplication?: { applicationId?: unknown };
  };
} | null;

(() => {
  const channel = "applytrack:jobstreet-applied-jobs";
  const origin = location.origin;

  function isAppliedJobsRequest(url: unknown) {
    try {
      const target = new URL(url as string | URL, location.href);
      return (
        /^\/(?:id\/)?my-activity\/applied-jobs\/?$/.test(location.pathname) &&
        target.origin === origin &&
        target.pathname === "/graphql"
      );
    } catch {
      return false;
    }
  }

  function publish(json: AppliedJobsReply) {
    if (json?.errors?.length) return;
    const edges = json?.data?.viewer?.appliedJobs?.edges;
    if (!Array.isArray(edges)) return;
    const jobs = (edges as ({ node?: AppliedJobNode } | null)[]).flatMap((edge) => {
      const node = edge?.node;
      // JobStreet may list an external application as soon as the user
      // clicks Apply. Only native applications count as verified here.
      if (node?.isExternal !== false || !/^\d+$/.test(node.job?.id ?? "")) return [];
      const job = node.job!;
      return [
        {
          applicationRequestId: node.applicationRequestId,
          isExternal: false,
          isActive: typeof node.isActive === "boolean" ? node.isActive : undefined,
          appliedAt: { dateTimeUtc: node.appliedAt?.dateTimeUtc },
          events: Array.isArray(node.events)
            ? node.events.map((event: { status?: unknown; timestamp?: SeekDate } | null) => ({
                status: event?.status,
                timestamp: { dateTimeUtc: event?.timestamp?.dateTimeUtc },
              }))
            : [],
          job: {
            id: job.id,
            title: job.title,
            advertiser: { name: job.advertiser?.name },
            location: { label: job.location?.label },
            salary: { label: job.salary?.label },
            workTypes: { label: job.workTypes?.label },
          },
        },
      ];
    });
    window.postMessage({ type: channel, jobs }, origin);
  }

  function publishJobDetails(json: unknown, jobId: string | undefined) {
    for (const result of [json].flat() as JobDetailsReply[]) {
      const data = result?.data;
      const job = data?.jobDetails?.job;
      if (job && /^\d+$/.test(String(job.id ?? ""))) {
        window.postMessage(
          {
            type: "applytrack:jobstreet-details",
            jobId: String(job.id),
            employmentType: job.workTypes?.label,
            salary: job.salary?.label,
            location: job.location?.label,
          },
          origin,
        );
      }
      const applicationId = data?.submitApplication?.applicationId;
      if (jobId && typeof applicationId === "string" && applicationId && !result?.errors?.length) {
        window.postMessage({ type: "applytrack:jobstreet-submitted", jobId }, origin);
      }
    }
  }

  function isJobRequest(raw: unknown, jobId: string | undefined) {
    try {
      const url = new URL(raw as string | URL, location.href);
      return Boolean(jobId) && url.origin === origin && url.pathname === "/graphql";
    } catch {
      return false;
    }
  }

  function currentJobId(): string | undefined {
    const direct = location.pathname.match(/^\/(?:id\/)?job\/(\d+)(?:\/apply(?:\/.*)?)?\/?$/)?.[1];
    const selected = new URLSearchParams(location.search).get("jobId");
    return direct || (selected && /^\d{1,24}$/.test(selected) ? selected : undefined);
  }

  const originalFetch = window.fetch;
  window.fetch = function (this: Window, ...args: Parameters<typeof fetch>) {
    const result = originalFetch.apply(this, args);
    const input = args[0];
    const url = input instanceof Request ? input.url : input;
    const list = isAppliedJobsRequest(url);
    const jobId = currentJobId();
    if (list || isJobRequest(url, jobId)) {
      void result
        .then((response) => {
          if (response.ok)
            return response
              .clone()
              .json()
              .then((json) => (list ? publish(json) : publishJobDetails(json, jobId)));
        })
        .catch(() => {});
    }
    return result;
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (
    this: XMLHttpRequest,
    ...args: [method: string, url: string | URL, ...rest: unknown[]]
  ) {
    const result = originalOpen.apply(this, args as unknown as Parameters<typeof originalOpen>);
    const list = isAppliedJobsRequest(args[1]);
    const jobId = currentJobId();
    if (list || isJobRequest(args[1], jobId)) {
      this.addEventListener(
        "load",
        () => {
          if (this.status !== 200) return;
          try {
            const json = this.responseType === "json" ? this.response : JSON.parse(this.responseText);
            if (list) publish(json);
            else publishJobDetails(json, jobId);
          } catch {
            // A non-JSON response is irrelevant to application tracking.
          }
        },
        { once: true },
      );
    }
    return result;
  };
})();
