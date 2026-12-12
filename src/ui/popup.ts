import { request } from "./data.ts";
import { boards, platformForUrl } from "../job-boards/platforms.ts";
import type { PlatformName } from "../job-boards/parsers/platform.ts";
import type { VaultData } from "../applications/types.ts";
import type { SyncResult } from "../background/board-sync.ts";

// The popup's elements are all in popup.html.
const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const button = (id: string) => $<HTMLButtonElement>(id);
const field = (id: string) => $<HTMLInputElement>(id);
const themeKey = "applytrack-theme";
const clearKey = "applytrack-popup-clear";
let tab: chrome.tabs.Tab | undefined;
let platform: PlatformName | undefined;
let configured = false;
let unlocked = false;

function status(message: string, tone = "") {
  $("status").className = "status " + tone;
  $("status").textContent = message;
}

function theme() {
  const dark = localStorage.getItem(themeKey) === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  $("themeToggle").textContent = dark ? "☀" : "☾";
}

async function dashboard(path = "dashboard.html") {
  await chrome.tabs.create({ url: chrome.runtime.getURL(path) });
  window.close();
}

function entry(label: string, detail: string, onOpen?: () => void, badge?: string) {
  const row = document.createElement("li");
  const text = document.createElement("div");
  text.className = "act-top";
  const title = document.createElement("span");
  title.className = "act-label";
  title.textContent = label;
  const date = document.createElement("small");
  date.textContent = detail;
  text.append(title);
  if (badge) {
    const indicator = document.createElement("span");
    indicator.className = "act-badge " + (badge === "Clicked Apply" ? "dup" : "ok");
    indicator.textContent = badge;
    text.append(indicator);
  }
  row.append(text, date);
  if (onOpen) {
    row.className = "clickable";
    row.tabIndex = 0;
    row.addEventListener("click", onOpen);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter") onOpen();
    });
  }
  return row;
}

/** Shows the sign-in or setup controls that fit the vault's state. */
function renderAuth() {
  $("authLoggedOut").hidden = unlocked;
  $("authLoggedIn").hidden = !unlocked;
  $("authPassword").hidden = !configured;
  $("passwordForm").hidden = !configured;
  $("setup").hidden = configured;
  $("recover").hidden = !configured;
}

/** Shows whether the active tab is a supported job board and what can be done there. */
async function renderTab() {
  $("tabName").textContent = platform ?? "Current tab";
  $("tabPill").textContent = platform ? "Supported" : "Manual capture";
  $("tabPill").classList.toggle("ready", Boolean(platform));
  $("tabDot").classList.toggle("ready", Boolean(platform));
  button("sync").disabled = !unlocked || !platform;
  button("sync").textContent = platform ? "Sync " + platform : "Sync applications";
  button("capture").disabled = true;
  if (unlocked && tab?.id !== undefined && Number.isInteger(tab.id)) {
    await chrome.sidePanel.setOptions({ tabId: tab.id, path: "capture-panel.html?tabId=" + tab.id, enabled: true });
    button("capture").disabled = false;
  }
  field("autoCaptureToggle").disabled = !unlocked || !platform;
}

/** How an application got its latest change, as shown in the activity list. */
function activityLabel(app: VaultData["applications"][number]) {
  if (app.status === "CLICKED_APPLY") return "Clicked Apply";
  if (app.source === "IMPORT") return "Synced";
  if (app.source === "EXTENSION") return "Captured";
  return "Updated";
}

/** The five most recently changed applications since the user last cleared the list. */
async function renderActivity() {
  const list = $("activity");
  list.replaceChildren();
  $("clearActivity").hidden = true;
  field("autoCaptureToggle").checked = false;
  if (!unlocked) {
    list.append(entry("Unlock ApplyTrack to see activity.", ""));
    return;
  }
  const data = await request<VaultData>("read");
  const since = Number(localStorage.getItem(clearKey) ?? 0);
  const recent = data.applications
    .filter((app) => Date.parse(app.updatedAt) > since)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 5);
  if (platform) {
    const access = await chrome.permissions.contains({ origins: boards[platform] });
    field("autoCaptureToggle").checked = access && data.settings.autoCapture?.[platform] === true;
  }
  $("clearActivity").hidden = recent.length === 0;
  for (const app of recent)
    list.append(
      entry(
        app.jobTitle + " · " + app.companyName,
        app.platform + " · " + new Date(app.updatedAt).toLocaleString(),
        () => void dashboard("dashboard.html#/applications/" + encodeURIComponent(app.id)),
        activityLabel(app),
      ),
    );
  if (!recent.length) list.append(entry("No recent activity.", ""));
}

async function render() {
  const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
  tab = active;
  platform = platformForUrl(tab?.url);
  const state = await request<{ configured: boolean; unlocked: boolean }>("status");
  ({ configured, unlocked } = state);
  renderAuth();
  await renderTab();
  await renderActivity();
}

function bind(id: string, event: string, handler: (event: Event) => unknown) {
  $(id).addEventListener(event, async (action) => {
    try {
      await handler(action);
    } catch (error) {
      status((error as Error).message ?? "Could not complete the action.", "error");
    }
  });
}

bind("themeToggle", "click", () => {
  localStorage.setItem(themeKey, localStorage.getItem(themeKey) === "dark" ? "light" : "dark");
  theme();
});
bind("options", "click", () => dashboard("dashboard.html#/settings"));
bind("open", "click", () => dashboard());
bind("setup", "click", () => dashboard("vault.html"));
bind("recover", "click", () => dashboard("vault.html?recover"));
function showLoginPassword(visible: boolean) {
  field("authPassword").type = visible ? "text" : "password";
  const toggle = $("authPasswordToggle");
  toggle.setAttribute("aria-label", visible ? "Hide local password" : "Show local password");
  toggle.setAttribute("aria-pressed", String(visible));
}
bind("authPasswordToggle", "click", () => showLoginPassword(field("authPassword").type === "password"));
bind("authLogout", "click", async () => {
  await request("lock");
  await render();
  status("ApplyTrack is locked.");
});
bind("passwordForm", "submit", async (event) => {
  event.preventDefault();
  await request("unlock", { password: field("authPassword").value });
  field("authPassword").value = "";
  showLoginPassword(false);
  await render();
  status("ApplyTrack is unlocked.", "ok");
});
bind("autoCaptureToggle", "change", async (event) => {
  const toggle = event.target as HTMLInputElement;
  const enabled = toggle.checked;
  try {
    if (enabled && !(await chrome.permissions.request({ origins: boards[platform as PlatformName] }))) {
      throw new Error("Site access was not granted.");
    }
    await request("register-boards");
    await request("auto-capture", { platform, enabled });
    status(enabled ? "Refresh the job board tab to start auto-capture." : "Auto-capture paused.", "ok");
  } catch (error) {
    toggle.checked = !enabled;
    throw error;
  }
});
bind("sync", "click", async () => {
  button("sync").disabled = true;
  try {
    if (!(await chrome.permissions.request({ origins: boards[platform as PlatformName] })))
      throw new Error("Site access was not granted.");
    status("Syncing " + platform + "…");
    const summary = await request<SyncResult>("sync-board", { platform, tabId: tab!.id, retryOnVisit: true });
    if ("pending" in summary) {
      status(summary.reason + " Sync will retry when you return to this job board with ApplyTrack unlocked.");
      return;
    }
    await render();
    status(
      summary.created +
        " new · " +
        summary.updated +
        " updated · " +
        summary.unchanged +
        " unchanged · " +
        summary.skipped +
        " skipped" +
        (summary.conflicts.length ? " · " + summary.conflicts.length + " conflicts" : "") +
        (summary.detailsUnavailable ? " · " + summary.detailsUnavailable + " without job details" : ""),
      "ok",
    );
  } finally {
    button("sync").disabled = !unlocked || !platform;
  }
});
bind("capture", "click", async () => {
  button("capture").disabled = true;
  try {
    await chrome.sidePanel.open({ tabId: tab!.id as number });
    window.close();
  } finally {
    button("capture").disabled = !unlocked;
  }
});
bind("clearActivity", "click", async () => {
  localStorage.setItem(clearKey, String(Date.now()));
  await render();
});
chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "vault-changed" && ["lock", "unlock"].includes(message.kind))
    void render().catch((error: Error) => status(error.message, "error"));
});
theme();
void render().catch((error: Error) => status(error.message, "error"));
