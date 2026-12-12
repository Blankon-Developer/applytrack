// Messages from job board pages: captures, submissions, status updates and apply flows.
// message-rules.ts has already checked that the page may send the message.
//
// Each message is handled in three steps:
//   1. look up details on the network, outside the vault queue (Glints submissions);
//   2. update the vault inside the queue, if the board has access and the vault is unlocked;
//   3. look up details the capture could not read, again outside the queue.
import { encryptVault } from "../vault/crypto.ts";
import { readVault } from "../vault/storage.ts";
import { hasAccess, postingId } from "../job-boards/platforms.ts";
import { activeSession, INDEED_DETAILS, openData, saveData, serialize } from "./vault-session.ts";
import { fillMissingJobDetails, readIndeedDetails, savePlatformRows } from "./platform-rows.ts";
import { readFlow, writeFlow } from "./apply-flow.ts";
import { loadGlintsModalDetails, loadGlintsSubmissionDetails } from "./glints-capture.ts";
import { fillCaptureMetadata, fillKalibrrCaptureLocation } from "./capture-lookups.ts";
import type { Bytes } from "../vault/crypto.ts";
import type { VaultRecord } from "../vault/storage.ts";
import type { VaultData } from "../applications/types.ts";
import type { SyncSummary, Trigger } from "../job-boards/platform-sync.ts";
import type { RawObject, SourceRow } from "../job-boards/row-values.ts";
import type { VaultSession } from "./vault-session.ts";
import type { JobDetails } from "./platform-rows.ts";
import type { FlowPayload } from "./apply-flow.ts";
import type { GlintsLookup } from "./glints-capture.ts";
import type { LocationLookup, MetadataLookup } from "./capture-lookups.ts";
import type { PageSender } from "./message-rules.ts";

/** A message from a board page. Fields vary by type and come from the page, so each handler checks them. */
export type PageMessage = Record<string, unknown> & { type: string; job?: RawObject };
// After prepare(): Glints submissions carry the details found for them.
type PreparedMessage = PageMessage & { details?: GlintsLookup["details"]; captureSessionId?: string };
type MessageContext = {
  message: PreparedMessage;
  sender: PageSender;
  platform: string;
  session: VaultSession;
  record: VaultRecord;
  key: Bytes;
  data: VaultData;
};
/** The reply to the page, plus lookups to run once the vault is saved (removed before replying). */
type Reply = Record<string, unknown> & {
  summary?: SyncSummary;
  locationLookup?: LocationLookup;
  metadataLookup?: MetadataLookup;
};

const SKIPPED: Reply = { skipped: true };
const MAX_CACHED_INDEED_DETAILS = 100;

export async function handlePageMessage(
  message: PageMessage,
  sender: PageSender,
  platform: string,
): Promise<Record<string, unknown>> {
  const prepared = await prepare(message, sender);
  const { locationLookup, metadataLookup, ...reply } = await serialize(() => handleInVault(prepared, sender, platform));
  if (locationLookup) await fillKalibrrCaptureLocation(sender, locationLookup).catch(() => {});
  if (metadataLookup) await fillCaptureMetadata(metadataLookup).catch(() => {});
  return reply;
}

// Glints pages only report ids or a title; the details come from the Glints API before saving.
async function prepare(message: PageMessage, sender: PageSender): Promise<PreparedMessage> {
  const loaders: Partial<Record<string, (sender: PageSender, message: PageMessage) => Promise<GlintsLookup>>> = {
    APPLYTRACK_GLINTS_SUBMITTED: loadGlintsSubmissionDetails,
    APPLYTRACK_GLINTS_MODAL_CONFIRM: loadGlintsModalDetails,
  };
  const load = loaders[message.type];
  if (!load) return message;
  const { details, sessionId } = await load(sender, message);
  return { ...message, details, captureSessionId: sessionId };
}

async function handleInVault(message: PreparedMessage, sender: PageSender, platform: string): Promise<Reply> {
  if (!(await hasAccess(platform))) return SKIPPED;
  const session = await activeSession();
  if (!session) return SKIPPED;
  const { record, key, data } = await openData(await readVault());
  const context: MessageContext = { message, sender, platform, session, record, key, data };
  // Indeed details are cached even without auto-capture, so "Capture this job" can use them.
  if (message.type === "APPLYTRACK_INDEED_DETAILS") return rememberIndeedDetails(context);
  if (data.settings.autoCapture?.[platform] !== true) return SKIPPED;
  const handler = handlers[message.type];
  return handler ? handler(context) : SKIPPED;
}

const handlers: Record<string, (context: MessageContext) => Promise<Reply>> = {
  APPLYTRACK_CAPTURE: saveCapture,
  APPLYTRACK_GLINTS_SUBMITTED: saveGlintsDetails,
  APPLYTRACK_GLINTS_MODAL_CONFIRM: saveGlintsDetails,
  APPLYTRACK_KALIBRR_SUBMITTED: saveKalibrrSubmission,
  APPLYTRACK_LINKEDIN_CONFIRM_EXTERNAL: (context) =>
    saveRows(context, { jobs: [context.message.job], stage: "applied" }),
  APPLYTRACK_INDEED_STATUS: (context) => saveRows(context, { jobs: [context.message.job] }),
  APPLYTRACK_FLOW_READ: ({ key, session, platform, sender }) =>
    readFlow({ key, sessionId: session.id, platform, sender }),
  APPLYTRACK_FLOW_WRITE: ({ key, session, platform, sender, message }) =>
    writeFlow({ key, sessionId: session.id, platform, sender, payload: message.payload as FlowPayload | undefined }),
};

async function saveRows(
  { record, key, data, platform }: MessageContext,
  rows: unknown,
  trigger: Trigger = "auto",
): Promise<{ ok: true; summary: SyncSummary }> {
  const summary = await savePlatformRows({ record, key, data }, platform, rows, trigger);
  return { ok: true, summary };
}

// A job captured from its page. JobStreet and Indeed pages often lack salary or employment type,
// so those are looked up on the posting afterwards.
async function saveCapture(context: MessageContext): Promise<Reply> {
  const { message, data, platform, session } = context;
  const rows = message.payload as SourceRow;
  const reply = await saveRows(context, rows, "capture");
  if ((platform !== "Indeed" && platform !== "JobStreet") || reply.summary.skipped) return reply;
  const jobId = postingId(platform, rows.jobUrl as string);
  const item =
    jobId &&
    data.applications.find(
      (application) => application.platform === platform && postingId(platform, application.jobUrl) === jobId,
    );
  if (!item || (item.salary && item.employmentType && (platform !== "JobStreet" || item.location))) return reply;
  return {
    ...reply,
    metadataLookup: {
      platform,
      jobId,
      applicationId: item.id,
      sessionId: session.id,
      needsSalary: !item.salary,
      needsType: !item.employmentType,
    },
  };
}

// The details were looked up for this session in prepare(); a submission names its job, so the details
// must be for that job, while a modal confirmation only needs details for some Glints job.
async function saveGlintsDetails(context: MessageContext): Promise<Reply> {
  const { message, platform, session } = context;
  const details = message.details;
  const jobId = postingId("Glints", details?.jobUrl);
  const rightJob = message.type === "APPLYTRACK_GLINTS_SUBMITTED" ? jobId === message.jobId : Boolean(jobId);
  if (
    platform !== "Glints" ||
    message.captureSessionId !== session.id ||
    !rightJob ||
    details?.platform !== "Glints" ||
    !details.jobTitle ||
    !details.companyName
  )
    return SKIPPED;
  return saveRows(context, details, "capture");
}

// Kalibrr's submission message has no location; it is read from the posting afterwards.
async function saveKalibrrSubmission(context: MessageContext): Promise<Reply> {
  const { message, data, session } = context;
  const reply = await saveRows(context, { jobs: [message.job] });
  if (reply.summary.skipped || message.job?.location) return reply;
  const jobId = String(message.job?.id ?? "");
  if (!/^\d{1,24}$/.test(jobId)) return reply;
  const application = data.applications.find(
    (item) => item.platform === "Kalibrr" && postingId("Kalibrr", item.jobUrl) === jobId,
  );
  if (!application || application.location) return reply;
  return { ...reply, locationLookup: { jobId, applicationId: application.id, sessionId: session.id } };
}

// Caches what an Indeed posting page shows, and fills gaps in the one captured application for it.
async function rememberIndeedDetails({ message, record, key, data }: MessageContext): Promise<Reply> {
  if (typeof message.jobKey !== "string" || !/^[a-f0-9]{16}$/i.test(message.jobKey)) return SKIPPED;
  const tidy = (value: unknown, max = 100) => (typeof value === "string" ? value.trim().slice(0, max) : "");
  const shown = {
    employmentType: tidy(message.employmentType),
    salary: tidy(message.salary),
    location: tidy(message.location, 200),
  };
  if (!shown.employmentType && !shown.salary && !shown.location) return SKIPPED;
  const id = message.jobKey.toLowerCase();
  const cached = await cacheIndeedDetails(key, id, shown);
  if (data.settings.autoCapture?.Indeed === true && fillCapturedIndeedJob(data, id, shown, cached)) {
    await saveData(record, key, data);
  }
  return { ok: true };
}

// Merges the details into the encrypted session cache, keeping the newest entries. Returns the merged entry.
async function cacheIndeedDetails(key: Bytes, id: string, shown: JobDetails): Promise<JobDetails> {
  const details = await readIndeedDetails(key);
  const previous = details[id];
  // Re-insert the entry so it counts as the newest when old entries are dropped.
  delete details[id];
  details[id] = {
    employmentType: shown.employmentType || previous?.employmentType,
    salary: shown.salary || previous?.salary,
    location: shown.location || previous?.location,
  };
  const newest = Object.fromEntries(Object.entries(details).slice(-MAX_CACHED_INDEED_DETAILS));
  await chrome.storage.session.set({ [INDEED_DETAILS]: await encryptVault(key, newest) });
  return details[id];
}

// Fills empty fields of the single captured application for this posting. True when one changed.
function fillCapturedIndeedJob(data: VaultData, id: string, shown: JobDetails, cached: JobDetails): boolean {
  const matches = data.applications.filter(
    (item) =>
      item.platform === "Indeed" &&
      ["EXTENSION", "IMPORT"].includes(item.source) &&
      (postingId("Indeed", item.jobUrl) || item.externalId) === id,
  );
  const [item] = matches;
  const fillsGap =
    matches.length === 1 &&
    ((!item.salary && shown.salary) ||
      (!item.employmentType && shown.employmentType) ||
      (!item.location && shown.location));
  if (!fillsGap) return false;
  Object.assign(item, fillMissingJobDetails(item, cached), { updatedAt: new Date().toISOString() });
  return true;
}
