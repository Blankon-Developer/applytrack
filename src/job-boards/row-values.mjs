// Small helpers for cleaning values read from job board pages.
export const text = (value, limit = 200) => (typeof value === "string" ? value.trim().slice(0, limit) : "");

// An ISO date for a date-like value, or undefined when it is not a valid date.
export const date = (value) => {
  if (!["string", "number"].includes(typeof value) && !(value instanceof Date)) return undefined;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : undefined;
};
