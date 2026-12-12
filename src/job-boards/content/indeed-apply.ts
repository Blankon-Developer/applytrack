void (async () => {
  const start = /^\/beta\/indeedapply\/applybyapplyablejobid\/?$/i.test(location.pathname);
  const form = /^\/beta\/indeedapply\/form(?:\/|$)/i.test(location.pathname);
  if (!start && !form) return;

  const message = (type: string, details?: Record<string, unknown>) =>
    chrome.runtime.sendMessage({ type, ...details }).catch(() => undefined);
  const initial = globalThis.applyTrackIndeedSnapshot();
  const { payload: stored } = start ? {} : ((await message("APPLYTRACK_FLOW_READ")) ?? {});
  const snapshot = initial ? { ...initial, expiresAt: Date.now() + 2 * 60 * 60_000 } : stored;
  if (initial || start) await message("APPLYTRACK_FLOW_WRITE", { payload: snapshot ?? null });
  if (!snapshot || snapshot.expiresAt <= Date.now()) return;

  const confirmation =
    /^(?:your application (?:has been|was) (?:successfully )?submitted(?: to .+)?|lamaran (?:anda |kamu )?(?:(?:telah|sudah) )?(?:berhasil )?(?:dikirim|terkirim)(?: ke .+)?)[.!]?$/i;
  function check() {
    const messages = document.querySelectorAll<HTMLElement>(
      "h1, h2, h3, [role='heading'], [role='status'], [role='alert']",
    );
    if (
      ![...messages].some(
        (element) =>
          element.getClientRects().length && confirmation.test((element.innerText ?? "").trim().replace(/\s+/g, " ")),
      )
    )
      return;
    observer.disconnect();
    void message("APPLYTRACK_CAPTURE", {
      payload: { ...snapshot, appliedAt: new Date().toISOString() },
      reason: "indeed-application-confirmed",
    }).then((reply) => {
      if (reply?.ok || reply?.skipped) void message("APPLYTRACK_FLOW_WRITE", { payload: null });
    });
  }
  const observer = new MutationObserver(check);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["class", "hidden", "style"],
  });
  check();
})();
