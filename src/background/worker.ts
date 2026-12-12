import { LOCK_ALARM, serialize, sessionKey } from "./vault-session.ts";
import { refreshReminders, REMINDER_ALARM } from "./reminder-alerts.ts";
import { forgetFlow } from "./apply-flow.ts";
import { handleVaultRequest } from "./vault-actions.ts";
import type { VaultRequest } from "./vault-actions.ts";
import { acceptsPageMessage } from "./message-rules.ts";
import type { PageSender } from "./message-rules.ts";
import { handlePageMessage } from "./page-messages.ts";
import type { PageMessage } from "./page-messages.ts";
import { forgetRevokedSyncs, retryBoardSync, syncBoard } from "./board-sync.ts";
import type { SyncInput } from "./board-sync.ts";
import { acceptJobStreetRows } from "../job-boards/history/jobstreet.ts";
import { platformForUrl, reconcileScripts } from "../job-boards/platforms.ts";

// The service worker: registers Chrome event listeners and routes messages. The work happens in the
// modules imported above.
const trustedPages = ["dashboard.html", "popup.html", "vault.html", "capture-panel.html"];

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") void chrome.tabs.create({ url: chrome.runtime.getURL("vault.html") });
  void chrome.alarms.create(REMINDER_ALARM, { periodInMinutes: 1 });
  void reconcileScripts().catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
  void chrome.alarms.create(REMINDER_ALARM, { periodInMinutes: 1 });
  void reconcileScripts().catch(() => {});
});
chrome.permissions.onAdded.addListener(() => void reconcileScripts().catch(() => {}));
chrome.permissions.onRemoved.addListener(() => {
  void reconcileScripts().catch(() => {});
  void serialize(forgetRevokedSyncs).catch(() => {});
});
chrome.tabs.onUpdated.addListener((_tabId, change, tab) => {
  if (change.status === "complete" || change.url) void retryBoardSync(tab).catch(() => {});
});
chrome.tabs.onActivated.addListener(({ tabId }) => {
  void chrome.tabs
    .get(tabId)
    .then(retryBoardSync)
    .catch(() => {});
});
chrome.tabs.onRemoved.addListener((tabId) => void forgetFlow(tabId));
chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === LOCK_ALARM) void serialize(sessionKey).catch(() => {});
  if (name === REMINDER_ALARM) refreshReminders();
});
chrome.notifications.onClicked.addListener((id) => {
  if (id === "applytrack-reminders") void chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
});
// Messages from ApplyTrack's own pages. Board sync and script registration run outside the vault queue.
type ExtensionRequest = VaultRequest & { type: "vault-request" };

function handleExtensionRequest(message: ExtensionRequest, sender: chrome.runtime.MessageSender): Promise<unknown> {
  if (message.action === "sync-board") return syncBoard((message.input ?? {}) as SyncInput);
  if (message.action === "register-boards") return reconcileScripts();
  return serialize(() => handleVaultRequest(message, sender));
}

function isTrustedPage(sender: chrome.runtime.MessageSender): boolean {
  const url = sender.url?.split(/[?#]/, 1)[0];
  return trustedPages.some((page) => chrome.runtime.getURL(page) === url);
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !message || typeof message.type !== "string") return;
  const failure = (error: unknown) =>
    respond({ ok: false, error: error instanceof Error ? error.message : "The operation failed." });
  if (message.type === "vault-request" && isTrustedPage(sender)) {
    handleExtensionRequest(message as ExtensionRequest, sender).then((value) => respond({ ok: true, value }), failure);
    return true;
  }
  // Everything else must come from a supported job board's top frame.
  const platform = platformForUrl(sender.url);
  if (!platform || sender.frameId !== 0 || !sender.tab?.id) return;
  // JobStreet hands over its Applied Jobs list during a sync; this does not touch the vault.
  if (message.type === "APPLYTRACK_SYNC_JOBSTREET" && platform === "JobStreet") {
    respond({ ok: acceptJobStreetRows(sender, message.jobs) });
    return;
  }
  // The checks above guarantee what PageSender promises: a URL and a tab with an id.
  const page = sender as PageSender;
  if (!acceptsPageMessage(message.type, { platform, url: page.url })) return;
  handlePageMessage(message as PageMessage, page, platform).then(respond, failure);
  return true;
});
