// Small helpers for cleaning values read from job board pages.
export const text = (value: unknown, limit = 200): string =>
  typeof value === "string" ? value.trim().slice(0, limit) : "";

// An ISO date for a date-like value, or undefined when it is not a valid date.
export const date = (value: unknown): string | undefined => {
  if (!["string", "number"].includes(typeof value) && !(value instanceof Date)) return undefined;
  const parsed = new Date(value as string | number | Date);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : undefined;
};

/**
 * A row read from a job board, before applyPlatformRows checks it. Values come from web pages and APIs,
 * so they stay unknown until then; status is an ApplyTrack status chosen by the history reader.
 */
export type SourceRow = Record<string, unknown> & { status?: string };

/** A JSON object read from a page or an API, not yet checked. */
export type RawObject = Record<string, unknown>;
