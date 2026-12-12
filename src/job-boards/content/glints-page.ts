// Observe Glints recommendation submissions that the signed-in page sends.
// This only reads the response to a request made by Glints; it never submits
// or replays an application.

// The parts of Glints' application reply that are read. Values come from the page.
type SubmissionReply = { data?: { JobId?: unknown; id?: unknown; createdAt?: unknown } } | null;

(() => {
  const channel = "applytrack:glints-submitted";

  function recommendationPage() {
    return /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/){0,2}(?:opportunities\/)?jobs\/recommended(?:\/|$)/i.test(location.pathname);
  }

  function submissionId(raw: unknown, method: unknown) {
    if (!recommendationPage() || String(method ?? "").toUpperCase() !== "POST") return;
    try {
      const url = new URL(raw as string | URL, location.href);
      if (url.origin !== location.origin) return;
      return url.pathname
        .match(/^\/api\/v2\/v2\/jobs\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/applications\/?$/i)?.[1]
        ?.toLowerCase();
    } catch {
      return;
    }
  }

  function publish(id: string, response: Response) {
    if (!response.ok || response.status < 200 || response.status >= 300) return;
    void response
      .clone()
      .json()
      .then((json: SubmissionReply) => {
        const data = json?.data;
        if (
          typeof data?.JobId !== "string" ||
          data.JobId.toLowerCase() !== id ||
          typeof data.id !== "string" ||
          !data.id ||
          !Number.isFinite(Date.parse(data.createdAt as string))
        )
          return;
        window.postMessage(
          {
            type: channel,
            jobId: id,
            applicationId: data.id,
            appliedAt: new Date(data.createdAt as string).toISOString(),
          },
          location.origin,
        );
      })
      .catch(() => {});
  }

  const originalFetch = window.fetch;
  window.fetch = function (this: Window, ...args: Parameters<typeof fetch>) {
    const input = args[0];
    const url = input instanceof Request ? input.url : input;
    const method = args[1]?.method ?? (input instanceof Request ? input.method : undefined);
    const id = submissionId(url, method);
    const result = originalFetch.apply(this, args);
    if (id) void result.then((response) => publish(id, response)).catch(() => {});
    return result;
  };

  const openedRequests = new WeakMap<XMLHttpRequest, string | undefined>();
  const originalOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (
    this: XMLHttpRequest,
    ...args: [method: string, url: string | URL, ...rest: unknown[]]
  ) {
    const result = originalOpen.apply(this, args as unknown as Parameters<typeof originalOpen>);
    openedRequests.set(this, submissionId(args[1], args[0]));
    return result;
  };
  const originalSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, ...args: Parameters<typeof originalSend>) {
    const id = openedRequests.get(this);
    if (id)
      this.addEventListener(
        "load",
        () => {
          if (this.status < 200 || this.status >= 300) return;
          try {
            const reply: SubmissionReply = this.responseType === "json" ? this.response : JSON.parse(this.responseText);
            const data = reply?.data;
            if (
              typeof data?.JobId !== "string" ||
              data.JobId.toLowerCase() !== id ||
              typeof data.id !== "string" ||
              !data.id ||
              !Number.isFinite(Date.parse(data.createdAt as string))
            )
              return;
            window.postMessage(
              {
                type: channel,
                jobId: id,
                applicationId: data.id,
                appliedAt: new Date(data.createdAt as string).toISOString(),
              },
              location.origin,
            );
          } catch {
            // Ignore non-JSON or incomplete responses.
          }
        },
        { once: true },
      );
    return originalSend.apply(this, args);
  };
})();
