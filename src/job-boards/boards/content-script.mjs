// A content script registration for chrome.scripting.registerContentScripts. Scripts are registered only
// while the user grants access to their job board, so they are not listed in the manifest.
export const contentScript = (name, matches, files, world = "ISOLATED", runAt = "document_start") => ({
  id: "applytrack-" + name,
  matches,
  js: files,
  world,
  runAt,
});
