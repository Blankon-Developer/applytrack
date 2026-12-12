// Runs a function in a job board tab's page context and returns its result.
// The function is serialized, so it must not use anything outside its own body.
export async function scriptResult(tab, func, args = []) {
  const [entry] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    world: "MAIN",
    func,
    args,
  });
  return entry?.result;
}
