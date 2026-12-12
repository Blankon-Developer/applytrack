// Requests from ApplyTrack's own pages: the dashboard, popup, setup page and capture panel.
// Actions are grouped by what they need: nothing, a vault that is set up, or the unlocked data.
// Actions that change data return saved(result) or unchanged(result); the dispatcher saves once.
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
import { boards, hasAccess } from "../job-boards/platforms.mjs";
import {
  lock,
  openData,
  PASSWORD,
  RECOVERY,
  remember,
  sessionKey,
  stateChanged,
  unlockKey,
  UNLOCK_THROTTLE,
  writeData,
} from "./vault-session.mjs";
import { refreshReminders } from "./reminder-alerts.mjs";
import { pendingSyncKeys, retryActiveBoard } from "./board-sync.mjs";
import { readCapturePanel } from "./capture-draft.mjs";

const MAX_BULK_SELECTION = 100;

export async function handleVaultRequest({ action, input = {} }, sender) {
  const record = await readVault();
  const context = { action, input, sender, record };
  if (Object.hasOwn(withoutVault, action)) return withoutVault[action](context);
  if (!record) throw new Error("Set up ApplyTrack first.");
  if (Object.hasOwn(withVault, action)) return withVault[action](context);
  const { key, data } = await openData(record);
  Object.assign(context, { key, data });
  if (Object.hasOwn(unlockedReads, action)) return unlockedReads[action](context);
  if (!Object.hasOwn(dataChanges, action)) throw new Error("Unknown ApplyTrack action.");
  const { result, save, replacement } = await dataChanges[action](context);
  if (!save) return result;
  const updated = replacement ?? data;
  await writeData(record, key, updated);
  await remember(key, updated.settings);
  refreshReminders();
  stateChanged("data");
  return result;
}

const saved = (result, replacement) => ({ result, save: true, replacement });
const unchanged = (result) => ({ result, save: false });

/* ----------------------------------------------------------- no vault needed */

const withoutVault = {
  status: async ({ record }) => ({ configured: Boolean(record), unlocked: Boolean(record && (await sessionKey())) }),
  lock: () => lock(),
  "capture-panel-read": ({ sender, record }) => readCapturePanel(sender, record),
  setup: setUp,
  reset,
};

// Creates the vault, empty or from a backup, and unlocks it.
async function setUp({ record, input }) {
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
}

async function reset({ input }) {
  if (input.confirmation !== "DELETE") throw new Error("Type DELETE to confirm.");
  await deleteVault();
  await chrome.storage.session.remove([UNLOCK_THROTTLE, ...pendingSyncKeys()]);
  await lock();
}

// A backup file, or the export format of the old ApplyTrack web app.
async function importData(input) {
  if (input.backup?.format === "applytrack-legacy") return validateData(input.backup, true);
  return validateData(await openBackup(input.passphrase, input.backup));
}

/* ------------------------------------------------- vault set up, may be locked */

const withVault = { unlock, recover };

async function unlock({ record, input }) {
  const key = await unlockKey(input.password, record.passwordKey, PASSWORD);
  const data = await decryptVault(key, record.payload);
  await remember(key, data.settings);
  refreshReminders();
  stateChanged("unlock");
  retryActiveBoard();
}

// Unlocks with the recovery code, sets a new password, and replaces the code that was used.
async function recover({ record, input }) {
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
}

/* ------------------------------------------------ unlocked, data not changed */

const unlockedReads = {
  read: ({ data }) => data,
  "inactivity-rule": ({ data }) => rule(data.settings),
  // Extends the auto-lock timer while the user is active.
  touch: ({ key, data }) => remember(key, data.settings),
  "change-password": changeSecret,
  "rotate-code": changeSecret,
};

// Re-wraps the data key with a new password or recovery code, after checking the current password.
async function changeSecret({ action, record, key, data, input }) {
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

/* ---------------------------------------------------------- unlocked, changes */

const dataChanges = {
  "save-application": ({ data, input }) => {
    const result = saveApplication(data, input);
    return result.duplicate ? unchanged(result) : saved(result);
  },
  "delete-application": ({ data, input }) => {
    data.applications = data.applications.filter(({ id }) => id !== input.id);
    data.reminders = data.reminders.filter(({ applicationId }) => applicationId !== input.id);
    return saved();
  },
  "bulk-applications": bulkApplications,
  "scan-reminders": ({ data }) => {
    const result = scanReminders(data);
    return result.created ? saved(result) : unchanged(result);
  },
  "run-inactivity-rule": ({ data }) => {
    const result = applyRule(data);
    return result.updated ? saved(result) : unchanged(result);
  },
  "set-inactivity-rule": ({ data, input }) => saved(setRule(data.settings, input)),
  "save-report": ({ data, input }) => {
    data.latestReport = validateReport(input);
    return saved(data.latestReport);
  },
  "add-reminder": ({ data, input }) => {
    saveReminder(data, input);
    return saved();
  },
  "finish-reminder": ({ data, input }) => {
    const reminder = data.reminders.find(({ id }) => id === input.id);
    if (!reminder) throw new Error("This reminder no longer exists.");
    reminder.done = true;
    reminder.status = input.status === "DISMISSED" ? "DISMISSED" : "DONE";
    reminder.resolvedAt = new Date().toISOString();
    return saved(reminder);
  },
  settings: ({ data, input }) => {
    if (!lockDurations.includes(input.lockMinutes)) throw new Error("Choose a valid lock duration.");
    data.settings = { ...data.settings, lockMinutes: input.lockMinutes, notifications: input.notifications === true };
    return saved();
  },
  "auto-capture": async ({ data, input }) => {
    if (!Object.hasOwn(boards, input.platform) || (input.enabled && !(await hasAccess(input.platform)))) {
      throw new Error("Grant access to the job board before enabling auto-capture.");
    }
    data.settings.autoCapture = { ...data.settings.autoCapture, [input.platform]: input.enabled === true };
    return saved();
  },
  export: async ({ data, input }) => {
    const backup = await createBackup(input.passphrase, data);
    data.settings.lastBackupAt = new Date().toISOString();
    return saved(backup);
  },
  "preview-excel-import": importExcel,
  "import-excel": importExcel,
  "preview-import": importBackup,
  import: importBackup,
};

// Deletes, or sets the status of, up to 100 selected applications.
function bulkApplications({ data, input }) {
  if (
    !Array.isArray(input.ids) ||
    !input.ids.length ||
    input.ids.length > MAX_BULK_SELECTION ||
    !input.ids.every((id) => typeof id === "string") ||
    !["delete", "status"].includes(input.action)
  )
    throw new Error("Select valid applications.");
  const selected = new Set(input.ids);
  const items = data.applications.filter(({ id }) => selected.has(id));
  if (input.action === "delete") {
    data.applications = data.applications.filter(({ id }) => !selected.has(id));
    data.reminders = data.reminders.filter(({ applicationId }) => !selected.has(applicationId));
    return saved({ deleted: items.length });
  }
  if (!Object.hasOwn(statuses, input.status)) throw new Error("Choose a valid status.");
  const changed = items.filter((item) => item.status !== input.status);
  for (const { id } of changed) {
    const result = saveApplication(data, { id, status: input.status, statusNote: input.note });
    if (result.duplicate) throw new Error("Resolve the duplicate before updating the selected applications.");
  }
  return saved({ updated: changed.length });
}

// The preview reports what an import would add; the import itself must match the previewed revision.
function importExcel({ action, record, data, input }) {
  if (action === "import-excel" && input.revision !== record.revision) {
    throw new Error("Your data changed. Preview the Excel import again.");
  }
  const { applications, added, duplicates } = importExcelApplications(data, input.rows);
  if (action === "preview-excel-import") return unchanged({ added, duplicates, revision: record.revision });
  if (!added) return unchanged({ added, duplicates });
  data.applications.push(...applications);
  return saved({ added, duplicates });
}

async function importBackup({ action, record, data, input }) {
  const incoming = await importData(input);
  const merged = mergeData(data, incoming);
  if (action === "preview-import") {
    return unchanged({
      ...merged.summary,
      revision: record.revision,
      applications: incoming.applications.length,
      totalReminders: incoming.reminders.length,
    });
  }
  if (input.revision !== record.revision) throw new Error("Your data changed. Preview the import again.");
  if (!["merge", "replace"].includes(input.mode)) throw new Error("Choose how to import the file.");
  return saved(undefined, input.mode === "replace" ? incoming : merged.data);
}
