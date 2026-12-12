import { argon2id } from "hash-wasm";

// Parameters for new envelopes: 64 MiB, 3 passes, 1 lane (above the OWASP minimum of 19 MiB, t=2).
export const ARGON2ID = Object.freeze({ name: "argon2id", m: 65536, t: 3, p: 1 });

// Bounds for parameters read from stored envelopes or imported backups, so a crafted
// file cannot force a huge allocation or a near-free derivation.
const MIN_MEMORY = 8192;
const MAX_MEMORY = 262144;
const MAX_PASSES = 10;

export function checkKdf(params) {
  const valid =
    params?.name === "argon2id" &&
    params.p === 1 &&
    Number.isInteger(params.m) &&
    params.m >= MIN_MEMORY &&
    params.m <= MAX_MEMORY &&
    Number.isInteger(params.t) &&
    params.t >= 1 &&
    params.t <= MAX_PASSES;
  if (!valid) throw new Error("Invalid encrypted data.");
  return params;
}

export async function deriveAesKey(secret, salt, params) {
  const { m, t, p } = checkKdf(params);
  const raw = await argon2id({
    password: secret.normalize("NFC"),
    salt,
    iterations: t,
    memorySize: m,
    parallelism: p,
    hashLength: 32,
    outputType: "binary",
  });
  try {
    return await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  } finally {
    raw.fill(0);
  }
}
