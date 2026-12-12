import { jobBoards } from "./boards/index.ts";
import type { PlatformName } from "./parsers/platform.ts";

// Host permissions of each job board, by name.
export const boards = Object.fromEntries(
  Object.entries(jobBoards).map(([name, board]) => [name, board.origins]),
) as Record<PlatformName, string[]>;

// Whether the user granted ApplyTrack access to every site of this job board.
export async function hasAccess(platform: string): Promise<boolean> {
  return (
    Object.hasOwn(boards, platform) &&
    (await chrome.permissions.contains({ origins: boards[platform as PlatformName] }))
  );
}

// The job board a URL belongs to, or undefined for other sites and non-HTTPS URLs.
export function platformForUrl(value: unknown): PlatformName | undefined {
  try {
    const url = new URL(value as string);
    if (url.protocol !== "https:") return undefined;
    for (const [platform, patterns] of Object.entries(boards)) {
      if (
        patterns.some((pattern) => {
          const host = pattern.slice("https://".length, -2);
          return host.startsWith("*.")
            ? url.hostname === host.slice(2) || url.hostname.endsWith(host.slice(1))
            : url.hostname === host;
        })
      )
        return platform as PlatformName;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

// The posting id in a job URL of the given board, or "" when the URL belongs elsewhere.
export function postingId(platform: string, value: string | null | undefined): string {
  if (!value || platformForUrl(value) !== platform) return "";
  const url = new URL(value);
  return jobBoards[platform as PlatformName].postingId(url);
}

// The Job Tracker list a LinkedIn URL shows ("applied" or "clicked_apply"), if any.
export function linkedInStage(value: unknown): "clicked_apply" | "applied" | undefined {
  if (platformForUrl(value) !== "LinkedIn") return undefined;
  const url = new URL(value as string);
  const stage = url.searchParams.get("stage");
  return /^\/jobs-tracker\/?$/.test(url.pathname) && (stage === "clicked_apply" || stage === "applied")
    ? stage
    : undefined;
}

let registration: Promise<void> = Promise.resolve();

// Registers the content scripts of boards the user grants access to, and removes the others.
// Calls run one after another, so overlapping permission changes cannot register a script twice.
export function reconcileScripts(): Promise<void> {
  const next = registration.then(async () => {
    const current = new Set((await chrome.scripting.getRegisteredContentScripts()).map(({ id }) => id));
    for (const { origins, contentScripts: spec } of Object.values(jobBoards)) {
      if (await chrome.permissions.contains({ origins })) {
        const newScripts = spec.filter(({ id }) => !current.has(id));
        if (newScripts.length) await chrome.scripting.registerContentScripts(newScripts);
      } else {
        const ids = spec.filter(({ id }) => current.has(id)).map(({ id }) => id);
        if (ids.length) await chrome.scripting.unregisterContentScripts({ ids });
      }
    }
  });
  registration = next.catch(() => {});
  return next;
}
