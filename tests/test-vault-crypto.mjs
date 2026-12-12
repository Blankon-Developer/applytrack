import test from "node:test";
import assert from "node:assert/strict";
import {
  createBackup, decryptVault, encryptVault, newDataKey, normalizeCode, openBackup,
  protect, recoveryCode, requirePassphrase, requireVaultPassword, unprotect,
} from "../src/vault/crypto.mjs";

const PURPOSE = "applytrack-password-v1";
const secret = "correct horse battery";
const value = Uint8Array.from({ length: 32 }, (_, index) => index);

function flipFirstByte(encoded) {
  const raw = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
  raw[0] ^= 1;
  return btoa(String.fromCharCode(...raw));
}

test("protect and unprotect round-trip a wrapped key", async () => {
  const envelope = await protect(secret, value, PURPOSE);
  assert.deepEqual(await unprotect(secret, envelope, PURPOSE), value);
});

test("unprotect rejects a wrong secret", async () => {
  const envelope = await protect(secret, value, PURPOSE);
  await assert.rejects(unprotect("wrong horse battery", envelope, PURPOSE));
});

test("unprotect rejects a different purpose", async () => {
  const envelope = await protect(secret, value, PURPOSE);
  await assert.rejects(unprotect(secret, envelope, "applytrack-recovery-v1"));
});

test("unprotect rejects tampered ciphertext, IV, or salt", async () => {
  const envelope = await protect(secret, value, PURPOSE);
  for (const field of ["ciphertext", "iv", "salt"]) {
    await assert.rejects(unprotect(secret, { ...envelope, [field]: flipFirstByte(envelope[field]) }, PURPOSE), field);
  }
});

test("each protect call uses a fresh salt and IV", async () => {
  const first = await protect(secret, value, PURPOSE);
  const second = await protect(secret, value, PURPOSE);
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.iv, second.iv);
});

test("vault payload round-trips with the data key", async () => {
  const key = newDataKey();
  const data = { applications: [{ id: "a", jobTitle: "Developer" }], reminders: [] };
  const envelope = await encryptVault(key, data);
  assert.deepEqual(await decryptVault(key, envelope), data);
  await assert.rejects(decryptVault(newDataKey(), envelope));
});

test("backup round-trips and rejects a wrong passphrase", async () => {
  const data = { applications: [], reminders: [], settings: {} };
  const backup = await createBackup("a long backup passphrase", data);
  assert.equal(backup.format, "applytrack-backup");
  assert.deepEqual(await openBackup("a long backup passphrase", backup), data);
  await assert.rejects(openBackup("another long passphrase", backup),
    { message: "The backup passphrase is incorrect or the file is damaged." });
  await assert.rejects(openBackup("a long backup passphrase", { ...backup, format: "other" }),
    { message: "This backup format is unsupported." });
});

test("recovery codes are 128-bit hex and normalize", () => {
  const code = recoveryCode();
  assert.match(code, /^([0-9A-F]{4}-){7}[0-9A-F]{4}$/);
  assert.equal(normalizeCode(code.toLowerCase().replaceAll("-", " ")), code.replaceAll("-", ""));
  assert.throws(() => normalizeCode("ABCD"), { message: "Enter your complete recovery code." });
});

test("password and passphrase length limits", () => {
  assert.equal(requireVaultPassword("12345678"), "12345678");
  assert.throws(() => requireVaultPassword("1234567"));
  assert.throws(() => requireVaultPassword("x".repeat(257)));
  assert.equal(requirePassphrase("123456789012"), "123456789012");
  assert.throws(() => requirePassphrase("12345678901"));
  assert.throws(() => requirePassphrase(42));
});
