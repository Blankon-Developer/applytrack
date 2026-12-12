import test from "node:test";
import assert from "node:assert/strict";
import {
  createBackup,
  decryptVault,
  encryptVault,
  newDataKey,
  normalizeCode,
  openBackup,
  OutdatedFormatError,
  protect,
  recoveryCode,
  requirePassphrase,
  requireVaultPassword,
  unprotect,
} from "../src/vault/crypto.mjs";
import { ARGON2ID, checkKdf, deriveAesKey } from "../src/vault/kdf.mjs";
import { throttleMessage, unlockDelay } from "../src/vault/throttle.mjs";
import { argon2id } from "hash-wasm";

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
  await assert.rejects(openBackup("another long passphrase", backup), {
    message: "The backup passphrase is incorrect or the file is damaged.",
  });
  await assert.rejects(openBackup("a long backup passphrase", { ...backup, format: "other" }), {
    message: "This backup format is unsupported.",
  });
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

test("hash-wasm matches the Argon2id reference test vector", async () => {
  // phc-winner-argon2 src/test.c: argon2id v=19, t=2, m=65536, p=1, "password", "somesalt".
  const hash = await argon2id({
    password: "password",
    salt: "somesalt",
    iterations: 2,
    memorySize: 65536,
    parallelism: 1,
    hashLength: 32,
    outputType: "hex",
  });
  assert.equal(hash, "09316115d5cf24ed5a15a31a3ba326e5cf32edc24702987c02b6566f61913cf7");
});

async function sealsWith(key, otherKey) {
  const iv = new Uint8Array(12);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, value);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv }, otherKey, sealed).then(
    () => true,
    () => false,
  );
}

test("deriveAesKey is deterministic and depends on secret, salt, and parameters", async () => {
  const salt = new Uint8Array(16).fill(7);
  const params = { ...ARGON2ID, m: 8192, t: 1 };
  const key = await deriveAesKey(secret, salt, params);
  assert.equal(key.extractable, false);
  assert.equal(await sealsWith(key, await deriveAesKey(secret, salt, params)), true);
  assert.equal(await sealsWith(key, await deriveAesKey("other secret", salt, params)), false);
  assert.equal(await sealsWith(key, await deriveAesKey(secret, new Uint8Array(16), params)), false);
  assert.equal(await sealsWith(key, await deriveAesKey(secret, salt, { ...params, t: 2 })), false);
});

test("deriveAesKey treats composed and decomposed Unicode passwords alike", async () => {
  const salt = new Uint8Array(16);
  const params = { ...ARGON2ID, m: 8192, t: 1 };
  const composed = await deriveAesKey("caf\u00e9 password", salt, params);
  assert.equal(await sealsWith(composed, await deriveAesKey("cafe\u0301 password", salt, params)), true);
});

test("checkKdf accepts the defaults and rejects unsafe parameters", () => {
  assert.equal(checkKdf(ARGON2ID), ARGON2ID);
  for (const params of [
    undefined,
    {},
    { ...ARGON2ID, name: "argon2i" },
    { ...ARGON2ID, p: 4 },
    { ...ARGON2ID, m: 4096 },
    { ...ARGON2ID, m: 1 << 20 },
    { ...ARGON2ID, m: "65536" },
    { ...ARGON2ID, t: 0 },
    { ...ARGON2ID, t: 11 },
    { ...ARGON2ID, t: 1.5 },
  ]) {
    assert.throws(() => checkKdf(params), { message: "Invalid encrypted data." }, JSON.stringify(params));
  }
});

test("protect writes a versioned Argon2id envelope", async () => {
  const envelope = await protect(secret, value, PURPOSE);
  assert.deepEqual(Object.keys(envelope).sort(), ["ciphertext", "iv", "kdf", "salt", "v"]);
  assert.equal(envelope.v, 2);
  assert.deepEqual(envelope.kdf, ARGON2ID);
  assert.notEqual(envelope.kdf, ARGON2ID);
});

test("unprotect rejects envelopes from the PBKDF2 format as outdated", async () => {
  const legacy = await protect(secret, value, PURPOSE);
  delete legacy.v;
  delete legacy.kdf;
  await assert.rejects(unprotect(secret, legacy, PURPOSE), OutdatedFormatError);
  await assert.rejects(unprotect(secret, { ...legacy, v: 1, kdf: ARGON2ID }, PURPOSE), OutdatedFormatError);
});

test("unprotect refuses out-of-bounds KDF parameters before deriving", async () => {
  const envelope = await protect(secret, value, PURPOSE);
  const started = performance.now();
  await assert.rejects(unprotect(secret, { ...envelope, kdf: { ...ARGON2ID, m: 1 << 22 } }, PURPOSE), {
    message: "Invalid encrypted data.",
  });
  assert.ok(performance.now() - started < 50);
});

test("openBackup reports version 1 backups as outdated", async () => {
  const backup = await createBackup("a long backup passphrase", {});
  assert.equal(backup.version, 2);
  await assert.rejects(openBackup("a long backup passphrase", { ...backup, version: 1 }), OutdatedFormatError);
});

test("the AES-GCM associated data covers purpose, version, and KDF parameters", async () => {
  const envelope = await protect(secret, value, PURPOSE);
  const salt = Uint8Array.from(atob(envelope.salt), (character) => character.charCodeAt(0));
  const key = await deriveAesKey(secret, salt, envelope.kdf);
  const decrypt = (additional) =>
    crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: Uint8Array.from(atob(envelope.iv), (character) => character.charCodeAt(0)),
        additionalData: new TextEncoder().encode(additional),
      },
      key,
      Uint8Array.from(atob(envelope.ciphertext), (character) => character.charCodeAt(0)),
    );
  assert.deepEqual(new Uint8Array(await decrypt(PURPOSE + "|v2|argon2id|m=65536|t=3|p=1")), value);
  await assert.rejects(decrypt(PURPOSE));
  await assert.rejects(decrypt(PURPOSE + "|v3|argon2id|m=65536|t=3|p=1"));
});

test("unlockDelay allows five free attempts, then backs off exponentially up to five minutes", () => {
  assert.deepEqual(
    [0, 1, 5, 6, 7, 10, 13, 14, 50].map(unlockDelay),
    [0, 0, 0, 2000, 4000, 32000, 256000, 300000, 300000],
  );
  assert.equal(unlockDelay(undefined), 0);
  assert.equal(throttleMessage(1), "Too many attempts. Try again in 1 second.");
  assert.equal(throttleMessage(31500), "Too many attempts. Try again in 32 seconds.");
});
