// Desktop notifications for follow-up reminders that are due.
import { decryptVault } from "../vault/crypto.mjs";
import { readVault } from "../vault/storage.mjs";
import { serialize, sessionKey } from "./vault-session.mjs";

export const REMINDER_ALARM = "check-reminders";

// Shows one notification when a follow-up reminder becomes due, unless it was already announced.
async function checkReminders() {
  const record = await readVault();
  const key = record && (await sessionKey());
  if (!key) return;
  const data = await decryptVault(key, record.payload);
  if (!data.settings.notifications) return;
  const due = data.reminders.filter((item) => !item.done && Date.parse(item.dueAt) <= Date.now());
  const notified = new Set((await chrome.storage.session.get("notified"))?.notified ?? []);
  if (due.some((item) => !notified.has(item.id))) {
    await chrome.notifications.create("applytrack-reminders", {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: "ApplyTrack reminders",
      message: "You have a follow-up due. Open ApplyTrack to view it.",
    });
    await chrome.storage.session.set({ notified: due.map(({ id }) => id) });
  }
}

// Checks reminders in the background, after any vault operation already queued.
export function refreshReminders() {
  void serialize(checkReminders).catch(() => {});
}
