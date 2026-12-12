// The parts of Indeed's viewjob GraphQL response that are read.
type ViewJobResponse = {
  data?: {
    viewjob?: {
      job?: {
        key?: unknown;
        compensation?: { formattedText?: unknown };
        location?: { formatted?: { long?: unknown }; city?: unknown };
      };
      details?: { jobTypeAndShiftSchedule?: { jobTypes?: unknown } };
    };
  };
} | null;

(() => {
  const source = window.fetch;
  function publish(json: unknown) {
    for (const response of [json].flat() as ViewJobResponse[]) {
      const row = response?.data?.viewjob;
      const job = row?.job;
      const key = job?.key;
      if (!row || !job || typeof key !== "string" || !/^[a-f0-9]{16}$/i.test(key)) continue;
      const jobTypes = row.details?.jobTypeAndShiftSchedule?.jobTypes;
      const employmentType = Array.isArray(jobTypes)
        ? jobTypes
            .filter((type) => typeof type === "string")
            .join(", ")
            .slice(0, 100)
        : "";
      const formattedPay = job.compensation?.formattedText;
      const salary = typeof formattedPay === "string" ? formattedPay.slice(0, 100) : "";
      const jobLocation = job.location?.formatted?.long ?? job.location?.city;
      const locationLabel = typeof jobLocation === "string" ? jobLocation.trim().slice(0, 200) : "";
      if (employmentType || salary || locationLabel)
        window.postMessage(
          {
            type: "applytrack:indeed-details",
            jobKey: key,
            employmentType,
            salary,
            location: locationLabel,
          },
          location.origin,
        );
    }
  }
  function isDetailsRequest(input: RequestInfo | URL) {
    try {
      const url = new URL(input instanceof Request ? input.url : input, location.href);
      return (
        url.protocol === "https:" && /^(?:apis|id|www)\.indeed\.com$/.test(url.hostname) && url.pathname === "/graphql"
      );
    } catch {
      return false;
    }
  }

  // The wrappers pass `arguments` through unchanged, so the page sees the native behavior.
  window.fetch = function (this: Window, input: RequestInfo | URL) {
    const response = source.apply(this, arguments as unknown as Parameters<typeof fetch>);
    if (isDetailsRequest(input)) {
      void response
        .then((res) => {
          if (res.ok) return res.clone().json().then(publish);
        })
        .catch(() => {});
    }
    return response;
  };
  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;
  const observed = new WeakSet<XMLHttpRequest>();
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, _method: string, url: string | URL) {
    const result = originalOpen.apply(this, arguments as unknown as Parameters<typeof originalOpen>);
    observed.delete(this);
    if (isDetailsRequest(url)) observed.add(this);
    return result;
  };
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest) {
    if (observed.has(this)) {
      this.addEventListener(
        "loadend",
        () => {
          if (this.status < 200 || this.status >= 300 || !isDetailsRequest(this.responseURL)) return;
          try {
            publish(this.responseType === "json" ? this.response : JSON.parse(this.responseText));
          } catch {
            // The response may have a different format.
          }
        },
        { once: true },
      );
    }
    return originalSend.apply(this, arguments as unknown as Parameters<typeof originalSend>);
  };
})();
