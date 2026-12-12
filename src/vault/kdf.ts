import { argon2id } from "hash-wasm";

export type KdfParams = { name: "argon2id"; m: number; t: number; p: number };

// Parameters for new envelopes: 64 MiB, 3 passes, 1 lane (above the OWASP minimum of 19 MiB, t=2).
export const ARGON2ID: Readonly<KdfParams> = Object.freeze({ name: "argon2id", m: 65536, t: 3, p: 1 });

// Bounds for parameters read from stored envelopes or imported backups, so a crafted
// file cannot force a huge allocation or a near-free derivation.
const MIN_MEMORY = 8192;
const MAX_MEMORY = 262144;
const MAX_PASSES = 10;

const isIntegerWithin = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

// Returns the parameters when they are within the bounds above, and throws otherwise.
export function checkKdf(params: unknown): KdfParams {
  const { name, m, t, p } = (params ?? {}) as Partial<KdfParams>;
  const valid =
    name === "argon2id" && p === 1 && isIntegerWithin(m, MIN_MEMORY, MAX_MEMORY) && isIntegerWithin(t, 1, MAX_PASSES);
  if (!valid) throw new Error("Invalid encrypted data.");
  return params as KdfParams;
}

export async function deriveAesKey(secret: string, salt: Uint8Array, params: unknown): Promise<CryptoKey> {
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
    return await crypto.subtle.importKey("raw", raw as Uint8Array<ArrayBuffer>, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
  } finally {
    raw.fill(0);
  }
}
