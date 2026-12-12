// The unlocked vault: its session key, auto-lock timer, unlock attempts, and reading and saving its data.
// The decrypted key lives only in chrome.storage.session, which Chrome keeps in memory.
import { decryptVault, encryptVault, OutdatedFormatError, unprotect } from "../vault/crypto.ts";
import type { Bytes, ProtectedEnvelope } from "../vault/crypto.ts";
import { writeVault } from "../vault/storage.ts";
import type { VaultRecord } from "../vault/storage.ts";
import type { Settings, VaultData } from "../applications/types.ts";
import { throttleMessage, unlockDelay } from "../vault/throttle.ts";
import { FLOW_PREFIX } from "./apply-flow.ts";

const SESSION = "vaultSession";
export const UNLOCK_THROTTLE = "unlockThrottle";
export const LOCK_ALARM = "vault-lock";
// Indeed posting details seen during this session; cleared on lock like the key.
export const INDEED_DETAILS = "indeedDetails";
// Purposes bound into each wrapped key, so a password envelope cannot be used as a recovery envelope.
export const PASSWORD = "applytrack-password-v1";
export const RECOVERY = "applytrack-recovery-v1";

/** The unlocked session. `key` holds the data key's bytes; `expiresAt` is null when auto-lock is off. */
export type VaultSession = { key: number[]; expiresAt: number | null; id: string };
type UnlockThrottle = { failures: number; until: number };
export type VaultChange = "lock" | "unlock" | "data";

let operations: Promise<unknown> = Promise.resolve();

// Runs vault operations one at a time, so two messages never read and write the same revision.
export function serialize<T>(action: () => T | PromiseLike<T>): Promise<T> {
  const result = operations.then(action);
  operations = result.catch(() => {});
  return result;
}

// Tells open extension pages that the vault was locked, unlocked or changed.
export function stateChanged(kind: VaultChange): void {
  void chrome.runtime.sendMessage({ type: "vault-changed", kind }).catch(() => {});
}

// Forgets the key and everything else that must not outlive the unlocked session.
export async function lock(): Promise<void> {
  const transient = Object.keys(await chrome.storage.session.get(null)).filter((key) => key.startsWith(FLOW_PREFIX));
  await chrome.storage.session.remove([SESSION, INDEED_DETAILS, ...transient]);
  await chrome.alarms.clear(LOCK_ALARM);
  stateChanged("lock");
}

// Stores the key for this session and (re)starts the auto-lock timer. The session id survives a renewal.
export async function remember(key: Bytes, settings: Settings): Promise<void> {
  const expiresAt = settings.lockMinutes === null ? null : Date.now() + settings.lockMinutes * 60_000;
  const current = (await chrome.storage.session.get(SESSION))[SESSION] as VaultSession | undefined;
  const id = current && (current.expiresAt === null || current.expiresAt > Date.now()) ? current.id : undefined;
  await chrome.storage.session.set({ [SESSION]: { key: [...key], expiresAt, id: id ?? crypto.randomUUID() } });
  if (expiresAt === null) await chrome.alarms.clear(LOCK_ALARM);
  else await chrome.alarms.create(LOCK_ALARM, { when: expiresAt });
}

// The current session, or null after it expired (which locks the vault).
export async function activeSession(): Promise<VaultSession | null> {
  const state = (await chrome.storage.session.get(SESSION))[SESSION] as VaultSession | undefined;
  if (!state) return null;
  if (state.expiresAt !== null && state.expiresAt <= Date.now()) {
    await lock();
    return null;
  }
  return state;
}

export async function sessionKey(): Promise<Bytes | null> {
  const state = await activeSession();
  return state && new Uint8Array(state.key);
}

// Decrypts the vault data with the session key, normalizing values saved by older versions.
// Fails when there is no vault or it is locked.
export async function openData(
  record: VaultRecord | undefined,
): Promise<{ record: VaultRecord; key: Bytes; data: VaultData }> {
  const key = record && (await sessionKey());
  if (!record || !key) throw new Error("Unlock ApplyTrack to continue.");
  const data = await decryptVault<VaultData>(key, record.payload);
  for (const application of data.applications) {
    if (application.platform === "Glints" && /^contractor$/i.test(application.employmentType ?? "")) {
      application.employmentType = "Contract";
    }
  }
  return { record, key, data };
}

// Encrypts the data and stores it as the next revision of the vault record.
export async function writeData(record: VaultRecord, key: Bytes, data: VaultData): Promise<void> {
  await writeVault({ ...record, payload: await encryptVault(key, data), revision: record.revision + 1 });
}

// Stores changed data and tells open extension pages to reload it.
export async function saveData(record: VaultRecord, key: Bytes, data: VaultData): Promise<void> {
  await writeData(record, key, data);
  stateChanged("data");
}

// Failed attempts are kept in session storage so restarting the service worker does not reset them.
export async function unlockKey(
  secret: unknown,
  envelope: ProtectedEnvelope | undefined,
  purpose: string,
): Promise<Bytes> {
  const stored = (await chrome.storage.session.get(UNLOCK_THROTTLE))[UNLOCK_THROTTLE] as UnlockThrottle | undefined;
  const throttle = stored ?? { failures: 0, until: 0 };
  const remaining = throttle.until - Date.now();
  if (remaining > 0) throw new Error(throttleMessage(remaining));
  let key: Bytes;
  try {
    key = await unprotect(secret, envelope, purpose);
  } catch (error) {
    if (error instanceof OutdatedFormatError) throw error;
    const failures = throttle.failures + 1;
    await chrome.storage.session.set({ [UNLOCK_THROTTLE]: { failures, until: Date.now() + unlockDelay(failures) } });
    throw new Error(purpose === PASSWORD ? "Incorrect password." : "Incorrect recovery code.");
  }
  if (throttle.failures) await chrome.storage.session.remove(UNLOCK_THROTTLE);
  return key;
}
