/** What the UI, the service worker and the content scripts know about a job board. */
export type JobBoard = {
  /** Shown in the UI and stored on applications. */
  name: string;
  /** Host permissions the user grants. Must match optional_host_permissions in the manifest. */
  origins: string[];
  /** The posting's id in a job URL on one of the origins, or "". */
  postingId: (url: URL) => string;
  /** Scripts registered while the user grants access to the board. */
  contentScripts: chrome.scripting.RegisteredContentScript[];
};

type World = `${chrome.scripting.ExecutionWorld}`;

// A content script registration for chrome.scripting.registerContentScripts. Scripts are registered only
// while the user grants access to their job board, so they are not listed in the manifest.
export const contentScript = (
  name: string,
  matches: string[],
  files: string[],
  world: World = "ISOLATED",
  runAt: chrome.extensionTypes.RunAt = "document_start",
): chrome.scripting.RegisteredContentScript => ({
  id: "applytrack-" + name,
  matches,
  js: files,
  // @types/chrome declares the worlds as an enum, but Chrome takes the plain strings.
  world: world as chrome.scripting.ExecutionWorld,
  runAt,
});
