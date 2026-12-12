import { createFakeChrome } from "./fake-chrome.mjs";
import { clearFakeIndexedDB, fakeIndexedDB } from "./fake-indexeddb.mjs";

let harness;

/**
 * Loads the service worker once per test file with fake chrome and IndexedDB globals.
 * The worker registers its listeners on import, so the fakes must exist first.
 */
export async function loadWorker() {
  if (!harness) {
    harness = createFakeChrome();
    globalThis.chrome = harness.chrome;
    globalThis.indexedDB = fakeIndexedDB;
    await import("../../src/background/worker.ts");
  }
  return harness;
}

/** Clears browser state between tests. Background tasks from the previous test are awaited first. */
export async function resetWorker() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  harness.reset();
  clearFakeIndexedDB();
}

export const PASSWORD = "correct horse battery";
export const RECOVERY_CODE = "0123-4567-89AB-CDEF-0123-4567-89AB-CDEF";

/** Creates and unlocks an empty vault. */
export async function setUpVault(worker) {
  await worker.request("setup", { password: PASSWORD, code: RECOVERY_CODE });
}
