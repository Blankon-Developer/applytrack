import {
  createBackup,
  decryptVault,
  encryptVault,
  newDataKey,
  normalizeCode,
  openBackup,
  protect,
  requireVaultPassword,
} from "../vault/crypto.mjs";
import { deleteVault, readVault, writeVault } from "../vault/storage.mjs";
import {
  lock,
  LOCK_ALARM,
  openData,
  PASSWORD,
  RECOVERY,
  remember,
  serialize,
  sessionKey,
  stateChanged,
  unlockKey,
  UNLOCK_THROTTLE,
  writeData,
} from "./vault-session.mjs";
import { refreshReminders, REMINDER_ALARM } from "./reminder-alerts.mjs";
import { fillMissingJobDetails, readIndeedDetails } from "./platform-rows.mjs";
import { readGlintsCaptureDetails } from "./glints-capture.mjs";
import { forgetFlow } from "./apply-flow.mjs";
import { acceptsPageMessage } from "./message-rules.mjs";
import { handlePageMessage } from "./page-messages.mjs";
import { forgetRevokedSyncs, pendingSyncKeys, retryActiveBoard, retryBoardSync, syncBoard } from "./board-sync.mjs";
import {
  emptyData,
  importExcelApplications,
  lockDurations,
  mergeData,
  saveApplication,
  saveReminder,
  statuses,
  validateData,
  validateReport,
} from "../applications/model.mjs";
import { applyRule, rule, scanReminders, setRule } from "../reminders/reminder-rules.mjs";
import { readJobPage } from "../job-boards/capture.mjs";
import { acceptJobStreetRows } from "../job-boards/board-readers.mjs";
import { boards, hasAccess, platformForUrl, postingId, reconcileScripts } from "../job-boards/platforms.mjs";

const trustedPages = ["dashboard.html", "popup.html", "vault.html", "capture-panel.html"];

async function importData(input) {
  if (input.backup?.format === "applytrack-legacy") return validateData(input.backup, true);
  return validateData(await openBackup(input.passphrase, input.backup));
}

async function capture(tabId) {
  let injection;
  try {
    [injection] = await chrome.scripting.executeScript({ target: { tabId }, func: readJobPage });
  } catch {
    throw new Error("Chrome blocked access to this tab. Use manual entry or open the job page directly.");
  }
  const draft = injection?.result;
  if (
    draft?.platform !== "Glints" ||
    !draft.jobTitle ||
    !draft.companyName ||
    (draft.jobUrl && draft.location && draft.employmentType)
  )
    return draft;
  const jobId = postingId("Glints", draft.jobUrl);
  try {
    const [details] = await chrome.scripting.executeScript({
      target: { tabId, documentIds: [injection.documentId] },
      func: readGlintsCaptureDetails,
      args: [jobId, draft.jobTitle, draft.companyName],
    });
    return { ...draft, ...details?.result };
  } catch {
    return draft;
  }
}

async function handle({ action, input = {} }, sender) {
  const record = await readVault();
  if (action === "status") return { configured: Boolean(record), unlocked: Boolean(record && (await sessionKey())) };
  if (action === "lock") return lock();
  if (action === "capture-panel-read") {
    const page = new URL(sender.url);
    if (page.pathname !== "/capture-panel.html") throw new Error("Open the capture panel first.");
    const id = page.searchParams.get("tabId");
    const tabId = /^\d+$/.test(id ?? "") ? Number(id) : undefined;
    if (!Number.isSafeInteger(tabId)) throw new Error("Open Capture this job from the job tab.");
    const key = record && (await sessionKey());
    if (!key) throw new Error("Unlock ApplyTrack to continue.");
    try {
      const draft = await capture(tabId);
      if (draft?.platform === "Glints" && !draft.jobUrl) {
        return {
          draft,
          tabId,
          warning: "Could not verify the selected job link. Open its detail page or enter the job link manually.",
        };
      }
      if (draft?.platform !== "Indeed") return { draft, tabId };
      const details = await readIndeedDetails(key);
      return { draft: fillMissingJobDetails(draft, details[postingId("Indeed", draft.jobUrl)]), tabId };
    } catch {
      return { draft: {}, tabId, warning: "Could not read this page. You can enter job details manually." };
    }
  }
  if (action === "setup") {
    if (record) throw new Error("ApplyTrack is already set up.");
    const password = requireVaultPassword(input.password);
    const code = normalizeCode(input.code);
    const data = input.backup ? await importData(input) : emptyData();
    const key = newDataKey();
    const [payload, passwordKey, recoveryKey] = await Promise.all([
      encryptVault(key, data),
      protect(password, key, PASSWORD),
      protect(code, key, RECOVERY),
    ]);
    await writeVault({ payload, passwordKey, recoveryKey, revision: 1 });
    await remember(key, data.settings);
    refreshReminders();
    stateChanged("data");
    return;
  }
  if (action === "reset") {
    if (input.confirmation !== "DELETE") throw new Error("Type DELETE to confirm.");
    await deleteVault();
    await chrome.storage.session.remove([UNLOCK_THROTTLE, ...pendingSyncKeys()]);
    await lock();
    return;
  }
  if (!record) throw new Error("Set up ApplyTrack first.");
  if (action === "unlock") {
    const key = await unlockKey(input.password, record.passwordKey, PASSWORD);
    const data = await decryptVault(key, record.payload);
    await remember(key, data.settings);
    refreshReminders();
    stateChanged("unlock");
    retryActiveBoard();
    return;
  }
  if (action === "recover") {
    const code = normalizeCode(input.oldCode);
    const replacement = normalizeCode(input.code);
    if (code === replacement) throw new Error("Save a different recovery code.");
    const password = requireVaultPassword(input.password);
    const key = await unlockKey(code, record.recoveryKey, RECOVERY);
    const data = await decryptVault(key, record.payload);
    const [passwordKey, recoveryKey] = await Promise.all([
      protect(password, key, PASSWORD),
      protect(replacement, key, RECOVERY),
    ]);
    await writeVault({ ...record, passwordKey, recoveryKey });
    await remember(key, data.settings);
    stateChanged("unlock");
    retryActiveBoard();
    refreshReminders();
    return;
  }

  const { key, data } = await openData(record);
  if (action === "read") return data;
  if (action === "inactivity-rule") return rule(data.settings);
  if (action === "touch") return remember(key, data.settings);
  if (action === "change-password" || action === "rotate-code") {
    await unlockKey(input.currentPassword, record.passwordKey, PASSWORD);
    const passwordKey =
      action === "change-password"
        ? await protect(requireVaultPassword(input.password), key, PASSWORD)
        : record.passwordKey;
    const recoveryKey =
      action === "rotate-code" ? await protect(normalizeCode(input.code), key, RECOVERY) : record.recoveryKey;
    await writeVault({ ...record, passwordKey, recoveryKey });
    return remember(key, data.settings);
  }

  let result;
  let updated = data;
  switch (action) {
    case "save-application":
      result = saveApplication(data, input);
      if (result.duplicate) return result;
      break;
    case "delete-application":
      data.applications = data.applications.filter(({ id }) => id !== input.id);
      data.reminders = data.reminders.filter(({ applicationId }) => applicationId !== input.id);
      break;
    case "bulk-applications": {
      if (
        !Array.isArray(input.ids) ||
        !input.ids.length ||
        input.ids.length > 100 ||
        !input.ids.every((id) => typeof id === "string") ||
        !["delete", "status"].includes(input.action)
      )
        throw new Error("Select valid applications.");
      const selected = new Set(input.ids);
      const items = data.applications.filter(({ id }) => selected.has(id));
      if (input.action === "delete") {
        data.applications = data.applications.filter(({ id }) => !selected.has(id));
        data.reminders = data.reminders.filter(({ applicationId }) => !selected.has(applicationId));
        result = { deleted: items.length };
      } else {
        if (!Object.hasOwn(statuses, input.status)) throw new Error("Choose a valid status.");
        const changed = items.filter((item) => item.status !== input.status);
        for (const { id } of changed) {
          const saved = saveApplication(data, { id, status: input.status, statusNote: input.note });
          if (saved.duplicate) throw new Error("Resolve the duplicate before updating the selected applications.");
        }
        result = { updated: changed.length };
      }
      break;
    }
    case "scan-reminders":
      result = scanReminders(data);
      if (!result.created) return result;
      break;
    case "run-inactivity-rule":
      result = applyRule(data);
      if (!result.updated) return result;
      break;
    case "set-inactivity-rule":
      result = setRule(data.settings, input);
      break;
    case "save-report":
      data.latestReport = validateReport(input);
      result = data.latestReport;
      break;
    case "add-reminder":
      saveReminder(data, input);
      break;
    case "finish-reminder": {
      const reminder = data.reminders.find(({ id }) => id === input.id);
      if (!reminder) throw new Error("This reminder no longer exists.");
      reminder.done = true;
      reminder.status = input.status === "DISMISSED" ? "DISMISSED" : "DONE";
      reminder.resolvedAt = new Date().toISOString();
      result = reminder;
      break;
    }
    case "settings":
      if (!lockDurations.includes(input.lockMinutes)) throw new Error("Choose a valid lock duration.");
      data.settings = { ...data.settings, lockMinutes: input.lockMinutes, notifications: input.notifications === true };
      break;
    case "auto-capture":
      if (!Object.hasOwn(boards, input.platform) || (input.enabled && !(await hasAccess(input.platform)))) {
        throw new Error("Grant access to the job board before enabling auto-capture.");
      }
      data.settings.autoCapture = { ...data.settings.autoCapture, [input.platform]: input.enabled === true };
      break;
    case "export":
      result = await createBackup(input.passphrase, data);
      data.settings.lastBackupAt = new Date().toISOString();
      break;
    case "preview-excel-import":
    case "import-excel": {
      if (action === "import-excel" && input.revision !== record.revision) {
        throw new Error("Your data changed. Preview the Excel import again.");
      }
      const { applications, added, duplicates } = importExcelApplications(data, input.rows);
      if (action === "preview-excel-import") return { added, duplicates, revision: record.revision };
      result = { added, duplicates };
      if (!added) return result;
      data.applications.push(...applications);
      break;
    }
    case "preview-import":
    case "import": {
      const incoming = await importData(input);
      const merged = mergeData(data, incoming);
      if (action === "preview-import") {
        return {
          ...merged.summary,
          revision: record.revision,
          applications: incoming.applications.length,
          totalReminders: incoming.reminders.length,
        };
      }
      if (input.revision !== record.revision) throw new Error("Your data changed. Preview the import again.");
      if (!["merge", "replace"].includes(input.mode)) throw new Error("Choose how to import the file.");
      updated = input.mode === "replace" ? incoming : merged.data;
      break;
    }
    default:
      throw new Error("Unknown ApplyTrack action.");
  }
  await writeData(record, key, updated);
  await remember(key, updated.settings);
  refreshReminders();
  stateChanged("data");
  return result;
}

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
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const url = sender.url?.split(/[?#]/, 1)[0];
  if (sender.id !== chrome.runtime.id || !message || typeof message.type !== "string") return;
  const failure = (error) =>
    respond({ ok: false, error: error instanceof Error ? error.message : "The operation failed." });
  if (message.type === "vault-request" && trustedPages.some((page) => chrome.runtime.getURL(page) === url)) {
    const operation =
      message.action === "sync-board"
        ? syncBoard(message.input ?? {})
        : message.action === "register-boards"
          ? reconcileScripts()
          : serialize(() => handle(message, sender));
    operation.then((value) => respond({ ok: true, value }), failure);
    return true;
  }
  const platform = platformForUrl(sender.url);
  if (!platform || sender.frameId !== 0 || !sender.tab?.id) return;
  if (message.type === "APPLYTRACK_SYNC_JOBSTREET" && platform === "JobStreet") {
    respond({ ok: acceptJobStreetRows(sender, message.jobs) });
    return;
  }
  if (!acceptsPageMessage(message.type, { platform, url: sender.url })) return;
  handlePageMessage(message, sender, platform).then(respond, failure);
  return true;
});
