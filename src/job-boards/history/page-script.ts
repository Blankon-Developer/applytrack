// Runs a function in a job board tab's page context and returns its result.
// The function is serialized, so it must not use anything outside its own body.
export async function scriptResult<Args extends unknown[], Result>(
  tab: chrome.tabs.Tab,
  func: (...args: Args) => Result,
  args?: Args,
): Promise<Awaited<Result> | undefined> {
  const [entry] = await chrome.scripting.executeScript({
    target: { tabId: tab.id! },
    world: "MAIN",
    func,
    args: args ?? ([] as unknown as Args),
  });
  return entry?.result as Awaited<Result> | undefined;
}
