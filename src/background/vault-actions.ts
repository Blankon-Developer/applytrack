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
} from "../vault/crypto.ts";
import type { Bytes } from "../vault/crypto.ts";
import { deleteVault, readVault, writeVault } from "../vault/storage.ts";
import type { VaultRecord } from "../vault/storage.ts";
import type { VaultData } from "../applications/types.ts";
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
} from "../applications/model.ts";
import { applyRule, rule, scanReminders, setRule } from "../reminders/reminder-rules.ts";
import { boards, hasAccess } from "../job-boards/platforms.ts";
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
} from "./vault-session.ts";
import { refreshReminders } from "./reminder-alerts.ts";
import { pendingSyncKeys, retryActiveBoard } from "./board-sync.ts";
import { readCapturePanel } from "./capture-draft.ts";

const MAX_BULK_SELECTION = 100;

/** A request's input as the page sent it. Each action checks the fields it reads. */
type Input = Record<string, unknown>;
export type VaultRequest = { action: string; input?: Input };
type Context = { action: string; input: Input; sender: chrome.runtime.MessageSender; record: VaultRecord | undefined };
type VaultContext = Context & { record: VaultRecord };
type UnlockedContext = VaultContext & { key: Bytes; data: VaultData };
/** What a data change returns: the reply, and whether (and what) to save. */
type Change = { result?: unknown; save: boolean; replacement?: VaultData };

export async function handleVaultRequest(
  { action, input = {} }: VaultRequest,
  sender: chrome.runtime.MessageSender,
): Promise<unknown> {
  const record = await readVault();
  const context: Context = { action, input, sender, record };
  if (Object.hasOwn(withoutVault, action)) return withoutVault[action](context);
  if (!record) throw new Error("Set up ApplyTrack first.");
  if (Object.hasOwn(withVault, action)) return withVault[action]({ ...context, record });
  const { key, data } = await openData(record);
  const unlocked: UnlockedContext = { ...context, record, key, data };
  if (Object.hasOwn(unlockedReads, action)) return unlockedReads[action](unlocked);
  if (!Object.hasOwn(dataChanges, action)) throw new Error("Unknown ApplyTrack action.");
  const { result, save, replacement } = await dataChanges[action](unlocked);
  if (!save) return result;
  const updated = replacement ?? data;
  await writeData(record, key, updated);
  await remember(key, updated.settings);
  refreshReminders();
  stateChanged("data");
  return result;
}

const saved = (result?: unknown, replacement?: VaultData): Change => ({ result, save: true, replacement });
const unchanged = (result: unknown): Change => ({ result, save: false });

/* ----------------------------------------------------------- no vault needed */

const withoutVault: Record<string, (context: Context) => Promise<unknown>> = {
  status: async ({ record }) => ({ configured: Boolean(record), unlocked: Boolean(record && (await sessionKey())) }),
  lock: () => lock(),
  "capture-panel-read": ({ sender, record }) => readCapturePanel(sender, record),
  setup: setUp,
  reset,
};

// Creates the vault, empty or from a backup, and unlocks it.
async function setUp({ record, input }: Context): Promise<void> {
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

async function reset({ input }: Context): Promise<void> {
  if (input.confirmation !== "DELETE") throw new Error("Type DELETE to confirm.");
  await deleteVault();
  await chrome.storage.session.remove([UNLOCK_THROTTLE, ...pendingSyncKeys()]);
  await lock();
}

// A backup file, or the export format of the old ApplyTrack web app.
async function importData(input: Input): Promise<VaultData> {
  if ((input.backup as { format?: unknown } | undefined)?.format === "applytrack-legacy")
    return validateData(input.backup, true);
  return validateData(await openBackup(input.passphrase, input.backup));
}

/* ------------------------------------------------- vault set up, may be locked */

const withVault: Record<string, (context: VaultContext) => Promise<void>> = { unlock, recover };

async function unlock({ record, input }: VaultContext): Promise<void> {
  const key = await unlockKey(input.password, record.passwordKey, PASSWORD);
  const data = await decryptVault<VaultData>(key, record.payload);
  await remember(key, data.settings);
  refreshReminders();
  stateChanged("unlock");
  retryActiveBoard();
}

// Unlocks with the recovery code, sets a new password, and replaces the code that was used.
async function recover({ record, input }: VaultContext): Promise<void> {
  const code = normalizeCode(input.oldCode);
  const replacement = normalizeCode(input.code);
  if (code === replacement) throw new Error("Save a different recovery code.");
  const password = requireVaultPassword(input.password);
  const key = await unlockKey(code, record.recoveryKey, RECOVERY);
  const data = await decryptVault<VaultData>(key, record.payload);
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

const unlockedReads: Record<string, (context: UnlockedContext) => unknown> = {
  read: ({ data }) => data,
  "inactivity-rule": ({ data }) => rule(data.settings),
  // Extends the auto-lock timer while the user is active.
  touch: ({ key, data }) => remember(key, data.settings),
  "change-password": changeSecret,
  "rotate-code": changeSecret,
};

// Re-wraps the data key with a new password or recovery code, after checking the current password.
async function changeSecret({ action, record, key, data, input }: UnlockedContext): Promise<void> {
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

const dataChanges: Record<string, (context: UnlockedContext) => Change | Promise<Change>> = {
  "save-application": ({ data, input }) => {
    const result = saveApplication(data, input);
    return "duplicate" in result ? unchanged(result) : saved(result);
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
    const lockMinutes = input.lockMinutes as number | null;
    if (!lockDurations.includes(lockMinutes)) throw new Error("Choose a valid lock duration.");
    data.settings = { ...data.settings, lockMinutes, notifications: input.notifications === true };
    return saved();
  },
  "auto-capture": async ({ data, input }) => {
    const platform = input.platform as string;
    if (!Object.hasOwn(boards, platform) || (input.enabled && !(await hasAccess(platform)))) {
      throw new Error("Grant access to the job board before enabling auto-capture.");
    }
    data.settings.autoCapture = { ...data.settings.autoCapture, [platform]: input.enabled === true };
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
function bulkApplications({ data, input }: UnlockedContext): Change {
  if (
    !Array.isArray(input.ids) ||
    !input.ids.length ||
    input.ids.length > MAX_BULK_SELECTION ||
    !input.ids.every((id) => typeof id === "string") ||
    !["delete", "status"].includes(input.action as string)
  )
    throw new Error("Select valid applications.");
  const selected = new Set(input.ids);
  const items = data.applications.filter(({ id }) => selected.has(id));
  if (input.action === "delete") {
    data.applications = data.applications.filter(({ id }) => !selected.has(id));
    data.reminders = data.reminders.filter(({ applicationId }) => !selected.has(applicationId));
    return saved({ deleted: items.length });
  }
  if (!Object.hasOwn(statuses, input.status as string)) throw new Error("Choose a valid status.");
  const changed = items.filter((item) => item.status !== input.status);
  for (const { id } of changed) {
    const result = saveApplication(data, { id, status: input.status, statusNote: input.note });
    if ("duplicate" in result) throw new Error("Resolve the duplicate before updating the selected applications.");
  }
  return saved({ updated: changed.length });
}

// The preview reports what an import would add; the import itself must match the previewed revision.
function importExcel({ action, record, data, input }: UnlockedContext): Change {
  if (action === "import-excel" && input.revision !== record.revision) {
    throw new Error("Your data changed. Preview the Excel import again.");
  }
  const { applications, added, duplicates } = importExcelApplications(data, input.rows);
  if (action === "preview-excel-import") return unchanged({ added, duplicates, revision: record.revision });
  if (!added) return unchanged({ added, duplicates });
  data.applications.push(...applications);
  return saved({ added, duplicates });
}

async function importBackup({ action, record, data, input }: UnlockedContext): Promise<Change> {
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
  if (!["merge", "replace"].includes(input.mode as string)) throw new Error("Choose how to import the file.");
  return saved(undefined, input.mode === "replace" ? incoming : merged.data);
}
