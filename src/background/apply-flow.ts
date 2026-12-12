// Apply flows remember the job a user started applying to in a tab, so the submission page can be
// recorded with the job's details even though it no longer shows them. Flows are encrypted with the
// session key, expire within two hours, and are forgotten when the tab closes or the vault locks.
//
// JobStreet and Glints open the application form in a new tab. A flow offered for "handoff" can be
// claimed once by a form tab for the same job, preferably the tab its job page opened.
import { decryptVault, encryptVault } from "../vault/crypto.ts";
import type { Bytes, SealedData } from "../vault/crypto.ts";
import { postingId } from "../job-boards/platforms.ts";
import type { PageSender } from "./message-rules.ts";

/** What a board page stores for its flow. Only these fields are checked; the rest is the page's own. */
export type FlowPayload = Record<string, unknown> & { jobUrl?: unknown; expiresAt?: unknown; handoff?: unknown };
/** A flow as kept in chrome.storage.session, under flowKey(tabId). */
type StoredFlow = { sessionId: string; platform: string; expiresAt: number; handoff?: boolean; payload: SealedData };
type FlowRequest = { key: Bytes; sessionId: string; platform: string; sender: PageSender };
type FlowReply = { ok: true; payload?: FlowPayload } | { skipped: true };

export const FLOW_PREFIX = "apply-flow:";
const MAX_AGE = 2 * 60 * 60_000;
const MAX_SIZE = 5000;
const handoffBoards = new Set(["JobStreet", "Glints"]);
const glintsJobPage = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/){0,2}(?:opportunities\/)?jobs\//i;
const jobStreetForm = /^\/(?:id\/)?job\/(\d{1,24})\/apply(?:\/|$)/;

const flowKey = (tabId: number) => FLOW_PREFIX + tabId;

export function forgetFlow(tabId: number): Promise<void> {
  return chrome.storage.session.remove(flowKey(tabId));
}

// The job id of an application form page, or undefined when the page is not a form.
function formJobId(platform: string, url: string): string | undefined {
  const pathname = new URL(url).pathname;
  if (platform === "JobStreet") return pathname.match(jobStreetForm)?.[1];
  if (platform === "Glints" && glintsJobPage.test(pathname)) return postingId(platform, url);
  return undefined;
}

// Stores the tab's flow, or forgets it when there is no payload.
export async function writeFlow({
  key,
  sessionId,
  platform,
  sender,
  payload,
}: FlowRequest & { payload?: FlowPayload }): Promise<FlowReply> {
  const storageKey = flowKey(sender.tab.id);
  if (!payload) {
    await chrome.storage.session.remove(storageKey);
    return { ok: true };
  }
  const expiresAt = payload.expiresAt as number;
  if (
    !postingId(platform, payload.jobUrl as string) ||
    !Number.isFinite(expiresAt) ||
    expiresAt <= Date.now() ||
    expiresAt > Date.now() + MAX_AGE ||
    JSON.stringify(payload).length > MAX_SIZE
  )
    return { skipped: true };
  const handoff = handoffBoards.has(platform) && payload.handoff === true && !payload.attempted;
  const flow: StoredFlow = {
    sessionId,
    platform,
    expiresAt,
    ...(handoff ? { handoff: true } : {}),
    payload: await encryptVault(key, payload),
  };
  await chrome.storage.session.set({ [storageKey]: flow });
  return { ok: true };
}

// Returns the tab's own flow, or on a form page, claims the flow another tab offered for this job.
export async function readFlow({ key, sessionId, platform, sender }: FlowRequest): Promise<FlowReply> {
  const storageKey = flowKey(sender.tab.id);
  const usable = (candidate: StoredFlow | undefined): candidate is StoredFlow =>
    candidate?.sessionId === sessionId && candidate.platform === platform && candidate.expiresAt > Date.now();
  const formJob = formJobId(platform, sender.url);
  const entry = (await chrome.storage.session.get(storageKey))[storageKey] as StoredFlow | undefined;
  if (usable(entry)) {
    const payload = await decryptVault<FlowPayload>(key, entry.payload);
    if (!formJob || postingId(platform, payload.jobUrl as string) === formJob) return { ok: true, payload };
  }
  if (!formJob) return { skipped: true };
  return claimHandoff({ key, platform, sender, storageKey, formJob, usable });
}

// Moves a flow offered for handoff to this form tab. Only the opener tab's flow is considered when the
// form was opened from another tab; otherwise any tab's, and two candidates are too ambiguous to pick.
async function claimHandoff({
  key,
  platform,
  sender,
  storageKey,
  formJob,
  usable,
}: Omit<FlowRequest, "sessionId"> & {
  storageKey: string;
  formJob: string;
  usable: (candidate: StoredFlow | undefined) => boolean;
}): Promise<FlowReply> {
  const openerId = sender.tab.openerTabId;
  const openerKey = openerId !== undefined && Number.isInteger(openerId) ? flowKey(openerId) : undefined;
  const entries = (await chrome.storage.session.get(openerKey ?? null)) as Record<string, StoredFlow>;
  const matches: { source: string; candidate: StoredFlow; payload: FlowPayload }[] = [];
  for (const [source, candidate] of Object.entries(entries)) {
    if (source === storageKey || !source.startsWith(FLOW_PREFIX) || !usable(candidate) || !candidate.handoff) continue;
    const payload = await decryptVault<FlowPayload>(key, candidate.payload);
    if (postingId(platform, payload.jobUrl as string) === formJob) matches.push({ source, candidate, payload });
    if (matches.length > 1) return { skipped: true };
  }
  if (!matches.length) return { skipped: true };
  const [{ source, candidate, payload }] = matches;
  await chrome.storage.session.set({ [storageKey]: { ...candidate, handoff: false } });
  await chrome.storage.session.remove(source);
  return { ok: true, payload };
}
