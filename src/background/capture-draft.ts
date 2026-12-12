// "Capture this job": the draft the capture panel fills in from the job page.
import { readJobPage } from "../job-boards/capture.ts";
import type { JobPage } from "../job-boards/capture.ts";
import type { VaultRecord } from "../vault/storage.ts";
import { postingId } from "../job-boards/platforms.ts";
import { sessionKey } from "./vault-session.ts";
import { fillMissingJobDetails, readIndeedDetails } from "./platform-rows.ts";
import { readGlintsCaptureDetails } from "./glints-capture.mjs";

// Reads the job from the tab, and on Glints adds details from the Glints API that the page does not show.
async function readDraft(tabId: number): Promise<JobPage | undefined> {
  let injection: chrome.scripting.InjectionResult<JobPage> | undefined;
  try {
    [injection] = await chrome.scripting.executeScript({ target: { tabId }, func: readJobPage });
  } catch {
    throw new Error("Chrome blocked access to this tab. Use manual entry or open the job page directly.");
  }
  const draft = injection?.result;
  if (
    draft?.platform !== "Glints" ||
    !draft.jobTitle ||
    !draft.companyName ||
    (draft.jobUrl && draft.location && draft.employmentType)
  )
    return draft;
  const jobId = postingId("Glints", draft.jobUrl);
  const documentId = injection?.documentId as string;
  try {
    const [details] = await chrome.scripting.executeScript({
      target: { tabId, documentIds: [documentId] },
      func: readGlintsCaptureDetails,
      args: [jobId, draft.jobTitle, draft.companyName],
    });
    return { ...draft, ...details?.result };
  } catch {
    return draft;
  }
}

// What the capture panel shows for the job tab it was opened from. Reading the page can fail; the panel
// then starts empty with a warning so the user can type the details.
export async function readCapturePanel(
  sender: chrome.runtime.MessageSender,
  record: VaultRecord | undefined,
): Promise<{ draft: JobPage | undefined; tabId: number; warning?: string }> {
  const page = new URL(sender.url as string);
  if (page.pathname !== "/capture-panel.html") throw new Error("Open the capture panel first.");
  const id = page.searchParams.get("tabId");
  const tabId = /^\d+$/.test(id ?? "") ? Number(id) : undefined;
  if (tabId === undefined || !Number.isSafeInteger(tabId)) throw new Error("Open Capture this job from the job tab.");
  const key = record && (await sessionKey());
  if (!key) throw new Error("Unlock ApplyTrack to continue.");
  try {
    const draft = await readDraft(tabId);
    if (draft?.platform === "Glints" && !draft.jobUrl) {
      return {
        draft,
        tabId,
        warning: "Could not verify the selected job link. Open its detail page or enter the job link manually.",
      };
    }
    if (draft?.platform !== "Indeed") return { draft, tabId };
    const details = await readIndeedDetails(key);
    return { draft: fillMissingJobDetails(draft, details[postingId("Indeed", draft.jobUrl)]), tabId };
  } catch {
    return { draft: {}, tabId, warning: "Could not read this page. You can enter job details manually." };
  }
}
