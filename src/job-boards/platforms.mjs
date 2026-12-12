import { jobBoards } from "./boards/index.mjs";

// Host permissions of each job board, by name.
export const boards = Object.fromEntries(Object.entries(jobBoards).map(([name, board]) => [name, board.origins]));

// Whether the user granted ApplyTrack access to every site of this job board.
export async function hasAccess(platform) {
  return Object.hasOwn(boards, platform) && (await chrome.permissions.contains({ origins: boards[platform] }));
}

export function platformForUrl(value) {
  try {
    const url = new URL(value);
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
        return platform;
    }
  } catch {
    return undefined;
  }
}

export function postingId(platform, value) {
  if (!value || platformForUrl(value) !== platform) return "";
  const url = new URL(value);
  return jobBoards[platform].postingId(url);
}

export function linkedInStage(value) {
  if (platformForUrl(value) !== "LinkedIn") return undefined;
  const url = new URL(value);
  const stage = url.searchParams.get("stage");
  return /^\/jobs-tracker\/?$/.test(url.pathname) && ["clicked_apply", "applied"].includes(stage) ? stage : undefined;
}

let registration = Promise.resolve();

export function reconcileScripts() {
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
