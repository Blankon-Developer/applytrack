import { jobBoards } from "./boards/index.mjs";
import { contentScript as script } from "./boards/content-script.mjs";

export const boards = {
  Glints: jobBoards.Glints.origins,
  JobStreet: jobBoards.JobStreet.origins,
  LinkedIn: jobBoards.LinkedIn.origins,
  Indeed: ["https://*.indeed.com/*"],
  Kalibrr: jobBoards.Kalibrr.origins,
};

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
  if (Object.hasOwn(jobBoards, platform)) return jobBoards[platform].postingId(url);
  switch (platform) {
    case "Indeed": {
      const key = url.searchParams.get("jk") ?? url.searchParams.get("vjk") ?? "";
      return /^[a-f0-9]{16}$/i.test(key) ? key.toLowerCase() : "";
    }
    default:
      return "";
  }
}

export function linkedInStage(value) {
  if (platformForUrl(value) !== "LinkedIn") return undefined;
  const url = new URL(value);
  const stage = url.searchParams.get("stage");
  return /^\/jobs-tracker\/?$/.test(url.pathname) && ["clicked_apply", "applied"].includes(stage) ? stage : undefined;
}

export const indeedMyJobs = /^https:\/\/myjobs\.indeed\.com\/(?:applied|interviews|archived)\/?(?:[?#]|$)/;

const matchingIndeed = ["https://myjobs.indeed.com/*"];
const scripts = {
  Glints: jobBoards.Glints.contentScripts,
  JobStreet: jobBoards.JobStreet.contentScripts,
  LinkedIn: jobBoards.LinkedIn.contentScripts,
  Indeed: [
    script(
      "indeed-details",
      ["https://id.indeed.com/*", "https://www.indeed.com/*"],
      ["adapters/indeed-details.js"],
      "MAIN",
    ),
    script(
      "indeed-details-bridge",
      ["https://id.indeed.com/*", "https://www.indeed.com/*"],
      ["adapters/indeed-details-bridge.js"],
    ),
    script(
      "indeed",
      ["https://smartapply.indeed.com/*"],
      ["adapters/indeed-snapshot.js", "adapters/indeed-apply.js"],
      "ISOLATED",
      "document_idle",
    ),
    script("indeed-myjobs", matchingIndeed, ["adapters/indeed-myjobs.js"]),
    script("indeed-myjobs-page", matchingIndeed, ["adapters/indeed-myjobs-page.js"], "MAIN"),
  ],
  Kalibrr: jobBoards.Kalibrr.contentScripts,
};

let registration = Promise.resolve();

export function reconcileScripts() {
  const next = registration.then(async () => {
    const current = new Set((await chrome.scripting.getRegisteredContentScripts()).map(({ id }) => id));
    for (const [platform, spec] of Object.entries(scripts)) {
      if (await chrome.permissions.contains({ origins: boards[platform] })) {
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
