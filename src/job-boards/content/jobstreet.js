(() => {
  const postingId = () => location.pathname.match(/^\/(?:id\/)?job\/(\d+)\/?$/)?.[1];
  const success = /^(?:(?:your )?application (?:has been |was )?(?:successfully )?(?:submitted|sent)|you(?: have|'ve) (?:successfully )?applied|successfully applied|thanks? (?:you )?for applying|lamaran(?: kamu| anda|mu)? (?:telah )?(?:berhasil )?(?:dikirim|terkirim)|berhasil melamar)[.!]?$/i;
  let pending;
  let details;
  let checking = false;
  const message = (type, details) => chrome.runtime.sendMessage({ type, ...details }).catch(() => undefined);
  const loaded = message("APPLYTRACK_FLOW_READ").then(({ payload } = {}) => { pending ??= payload; });

  function successVisible() {
    const elements = document.querySelectorAll("main h1, main h2, [role='alert'], [role='status'], [role='dialog'] h1, [role='dialog'] h2");
    return [...elements].some((element) => element.getClientRects().length &&
      element.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) !== false &&
      success.test((element.innerText || "").trim().replace(/\s+/g, " ")));
  }

  function arm(payload) {
    pending = payload;
    void message("APPLYTRACK_FLOW_WRITE", { payload });
  }

  function markAttempt() {
    if (postingId() && pending?.jobUrl.endsWith("/" + postingId())) arm({ ...pending, attempted: true });
  }

  document.addEventListener("click", (event) => {
    if (!event.isTrusted) return;
    const control = event.target instanceof Element ? event.target.closest("a, button, [role='button']") : null;
    const label = (control?.getAttribute("aria-label") || control?.innerText || "").trim();
    if (/^(?:kirim(?: lamaran)?|submit(?: application)?|send application)$/i.test(label) && pending) {
      markAttempt();
      return;
    }
    if (control?.getAttribute("data-automation") !== "job-detail-apply" &&
      !/^(?:lamar(?: sekarang| pekerjaan ini| cepat)?|lamaran cepat|kirim lamaran|quick apply|apply(?: now| for this job)?)$/i.test(label)) return;
    const id = postingId();
    if (!id || successVisible() || (control instanceof HTMLAnchorElement && control.origin !== location.origin)) return;
    const snapshot = scrapePage();
    if (snapshot.jobTitle && snapshot.companyName) arm({
      ...snapshot, jobUrl: "https://id.jobstreet.com/id/job/" + id,
      employmentType: details?.jobId === id && details.employmentType || snapshot.employmentType,
      salary: details?.jobId === id && details.salary || snapshot.salary,
      attempted: false, expiresAt: Date.now() + 30 * 60_000,
    });
  }, true);
  document.addEventListener("submit", (event) => { if (event.isTrusted) markAttempt(); }, true);

  async function captureConfirmed(confirmedId) {
    await loaded;
    if (checking) return;
    const url = confirmedId && "https://id.jobstreet.com/id/job/" + confirmedId;
    const current = pending?.expiresAt > Date.now() ? pending : undefined;
    if (!confirmedId && (!current || !successVisible() ||
      postingId() && (!current.attempted || !current.jobUrl.endsWith("/" + postingId())))) return;
    const snapshot = confirmedId && current?.jobUrl !== url ? { ...scrapePage(), jobUrl: url } : current;
    if (!snapshot?.jobTitle || !snapshot.companyName) return;
    checking = true;
    pending = undefined;
    const reply = await message("APPLYTRACK_CAPTURE", {
      payload: { ...snapshot, appliedAt: new Date().toISOString() }, reason: "jobstreet-confirmed",
    });
    if (!reply?.ok && !reply?.skipped) pending ??= current;
    else if (!pending) void message("APPLYTRACK_FLOW_WRITE", { payload: null });
    checking = false;
  }
  setInterval(() => void captureConfirmed(), 750);

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== location.origin) return;
    const payload = event.data;
    if (payload?.type === "applytrack:jobstreet-details" && payload.jobId === postingId()) {
      details = payload;
      if (pending?.jobUrl.endsWith("/" + payload.jobId)) arm({
        ...pending, employmentType: payload.employmentType || pending.employmentType, salary: payload.salary || pending.salary,
      });
      return;
    }
    if (payload?.type === "applytrack:jobstreet-submitted" &&
      (payload.jobId === location.pathname.match(/^\/(?:id\/)?job\/(\d+)\/apply\/?$/)?.[1] ||
        pending?.jobUrl === "https://id.jobstreet.com/id/job/" + payload.jobId)) {
      void captureConfirmed(payload.jobId);
      return;
    }
    if (payload?.type !== "applytrack:jobstreet-applied-jobs" ||
      !/^\/(?:id\/)?my-activity\/applied-jobs\/?$/.test(location.pathname) ||
      !Array.isArray(event.data.jobs)) return;
    void message("APPLYTRACK_SYNC_JOBSTREET", { jobs: event.data.jobs });
  });
})();
