// Details that a capture could not read from the page, looked up after the capture has been saved.
// The lookups run outside the vault queue because they wait on the network; the update is applied
// only if nothing changed meanwhile.
import { readVault } from "../vault/storage.ts";
import { fetchKalibrrPostingLocation } from "../job-boards/history/kalibrr.ts";
import { loadIndeedCaptureDetails } from "../job-boards/history/indeed-posting.ts";
import { loadJobStreetPostingDetails } from "../job-boards/history/jobstreet-posting.ts";
import { hasAccess, postingId } from "../job-boards/platforms.ts";
import { activeSession, openData, saveData, serialize } from "./vault-session.ts";
import { fillMissingJobDetails } from "./platform-rows.ts";
import type { PageSender } from "./message-rules.ts";
import type { ApplicationRecord } from "../applications/types.ts";

/** Which captured application a lookup fills, and the unlocked session it was captured in. */
type CaptureTarget = { platform: string; jobId: string; applicationId: string; sessionId: string };
export type MetadataLookup = CaptureTarget & { needsSalary: boolean; needsType: boolean };
export type LocationLookup = Omit<CaptureTarget, "platform">;

// Applies `update` to a captured application if the same session is still unlocked, the board still has
// access and auto-capture, and the application still points to the job. `update` returns whether it
// changed anything.
function updateCapturedApplication(
  { platform, jobId, applicationId, sessionId }: CaptureTarget,
  update: (item: ApplicationRecord) => boolean,
): Promise<void> {
  return serialize(async () => {
    if ((await activeSession())?.id !== sessionId || !(await hasAccess(platform))) return;
    const { record, key, data } = await openData(await readVault());
    if (data.settings.autoCapture?.[platform] !== true) return;
    const item = data.applications.find(({ id }) => id === applicationId);
    if (!item || postingId(platform, item.jobUrl) !== jobId || !update(item)) return;
    item.updatedAt = new Date().toISOString();
    await saveData(record, key, data);
  });
}

// Kalibrr's submission message has no location; read it from the posting with the user's session.
export async function fillKalibrrCaptureLocation(
  sender: PageSender,
  { jobId, applicationId, sessionId }: LocationLookup,
): Promise<void> {
  const location = await fetchKalibrrPostingLocation(sender.tab, new URL(sender.url).origin, jobId);
  if (typeof location !== "string" || !location.trim()) return;
  await updateCapturedApplication({ platform: "Kalibrr", jobId, applicationId, sessionId }, (item) => {
    if (item.location) return false;
    item.location = location.trim().slice(0, 200);
    return true;
  });
}

// Fills salary, employment type and location of a JobStreet or Indeed capture from the posting page.
export async function fillCaptureMetadata({
  platform,
  jobId,
  applicationId,
  sessionId,
  needsSalary,
  needsType,
}: MetadataLookup): Promise<void> {
  const fields =
    platform === "JobStreet"
      ? await loadJobStreetPostingDetails(jobId)
      : await loadIndeedCaptureDetails(jobId, { needsSalary, needsType });
  if (!fields.salary && !fields.employmentType && !fields.location) return;
  await updateCapturedApplication({ platform, jobId, applicationId, sessionId }, (item) => {
    const fillsGap =
      (!item.salary && fields.salary) ||
      (!item.employmentType && fields.employmentType) ||
      (!item.location && fields.location);
    if (item.platform !== platform || !fillsGap) return false;
    Object.assign(item, fillMissingJobDetails(item, fields));
    return true;
  });
}
