import { ARGON2ID, checkKdf, deriveAesKey } from "./kdf.mjs";

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const ENVELOPE_VERSION = 2;
const BACKUP_VERSION = 2;

// Data in a format this build no longer reads, as opposed to a wrong secret or damaged data.
export class OutdatedFormatError extends Error {}

function random(size) {
  return crypto.getRandomValues(new Uint8Array(size));
}

function bytes(value, size) {
  if (typeof value !== "string") throw new Error("Invalid encrypted data.");
  const decoded = atob(value);
  if (size !== undefined && decoded.length !== size) {
    throw new Error("Invalid encrypted data.");
  }
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

function base64(value) {
  const chunks = [];
  for (let offset = 0; offset < value.length; offset += 8192) {
    chunks.push(String.fromCharCode(...value.subarray(offset, offset + 8192)));
  }
  return btoa(chunks.join(""));
}

export function recoveryCode() {
  const hex = Array.from(random(16), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return hex.match(/.{4}/g).join("-").toUpperCase();
}

export function normalizeCode(code) {
  const normalized = String(code ?? "")
    .replace(/[\s-]/g, "")
    .toUpperCase();
  if (!/^[0-9A-F]{32}$/.test(normalized)) throw new Error("Enter your complete recovery code.");
  return normalized;
}

export function requirePassphrase(value) {
  if (typeof value !== "string" || value.length < 12 || value.length > 256) {
    throw new Error("Use a passphrase between 12 and 256 characters.");
  }
  return value;
}

export function requireVaultPassword(value) {
  if (typeof value !== "string" || value.length < 8 || value.length > 256) {
    throw new Error("Use a password between 8 and 256 characters.");
  }
  return value;
}

export function newDataKey() {
  return random(32);
}

function derivedKey(secret, salt, params) {
  if (typeof secret !== "string" || !secret.length || secret.length > 256) {
    throw new Error("Enter a valid passphrase.");
  }
  return deriveAesKey(secret, salt, params);
}

async function seal(key, value, purpose) {
  const iv = random(12);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(purpose) },
    key,
    value,
  );
  return { iv: base64(iv), ciphertext: base64(new Uint8Array(encrypted)) };
}

function open(key, envelope, purpose) {
  const iv = bytes(envelope.iv, 12);
  return crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(purpose) },
    key,
    bytes(envelope.ciphertext),
  );
}

// Authenticate the envelope's format version and KDF parameters along with its purpose.
function envelopeContext(purpose, version, { name, m, t, p }) {
  return `${purpose}|v${version}|${name}|m=${m}|t=${t}|p=${p}`;
}

export async function protect(secret, value, purpose) {
  const salt = random(16);
  const key = await derivedKey(secret, salt, ARGON2ID);
  const context = envelopeContext(purpose, ENVELOPE_VERSION, ARGON2ID);
  return { v: ENVELOPE_VERSION, kdf: { ...ARGON2ID }, salt: base64(salt), ...(await seal(key, value, context)) };
}

export async function unprotect(secret, envelope, purpose) {
  if (envelope?.v !== ENVELOPE_VERSION || !envelope.kdf) {
    throw new OutdatedFormatError(
      "This data was created by an older ApplyTrack build and can no longer be opened. Start over with an empty vault.",
    );
  }
  const params = checkKdf(envelope.kdf);
  const key = await derivedKey(secret, bytes(envelope.salt, 16), params);
  return new Uint8Array(await open(key, envelope, envelopeContext(purpose, envelope.v, params)));
}

function importDataKey(rawKey) {
  return crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptVault(rawKey, data) {
  return seal(await importDataKey(rawKey), encoder.encode(JSON.stringify(data)), "applytrack-vault-v1");
}

export async function decryptVault(rawKey, envelope) {
  const plaintext = await open(await importDataKey(rawKey), envelope, "applytrack-vault-v1");
  return JSON.parse(decoder.decode(plaintext));
}

export async function createBackup(passphrase, data) {
  return {
    format: "applytrack-backup",
    version: BACKUP_VERSION,
    payload: await protect(requirePassphrase(passphrase), encoder.encode(JSON.stringify(data)), "applytrack-backup-v1"),
  };
}

export async function openBackup(passphrase, backup) {
  if (backup?.format !== "applytrack-backup") throw new Error("This backup format is unsupported.");
  if (backup.version !== BACKUP_VERSION) {
    throw new OutdatedFormatError("This backup was created by an older ApplyTrack build and is no longer supported.");
  }
  try {
    return JSON.parse(decoder.decode(await unprotect(passphrase, backup.payload, "applytrack-backup-v1")));
  } catch {
    throw new Error("The backup passphrase is incorrect or the file is damaged.");
  }
}
