// Which job board pages may send each message to the service worker. This is the boundary between web
// pages and the vault: a message type missing here, or sent from any other page, is ignored.
// The sender must also be this extension's content script in the tab's top frame (checked by the caller).
import { indeedMyJobs } from "../job-boards/boards/indeed.ts";
import { linkedInStage } from "../job-boards/platforms.ts";

/** A sender the worker accepted: a supported board's top frame in a tab. */
export type PageSender = chrome.runtime.MessageSender & { url: string; tab: chrome.tabs.Tab & { id: number } };

/** The page a message came from: the tab's URL and the board it belongs to. */
export type SenderPage = { platform: string | undefined; url: string };
type Rule = (page: SenderPage) => boolean;

const indeedApplyForm = /^https:\/\/smartapply\.indeed\.com\/beta\/indeedapply\//i;
const indeedJobPage = /^https:\/\/(?:id|www)\.indeed\.com\//;
// Boards whose apply flows span several pages.
const flowPage: Rule = ({ platform, url }) =>
  platform === "JobStreet" || platform === "Glints" || indeedApplyForm.test(url);

const rules: Record<string, Rule> = {
  // "Capture this job" and auto-capture on any supported board.
  ONWARD_CAPTURE: () => true,
  // Glints reports a submitted application or a confirmed apply modal.
  ONWARD_GLINTS_SUBMITTED: ({ platform }) => platform === "Glints",
  ONWARD_GLINTS_MODAL_CONFIRM: ({ platform }) => platform === "Glints",
  // A page remembers or recalls the job being applied to.
  ONWARD_FLOW_READ: flowPage,
  ONWARD_FLOW_WRITE: flowPage,
  ONWARD_KALIBRR_SUBMITTED: ({ platform }) => platform === "Kalibrr",
  // The LinkedIn tracker confirms that a "Clicked Apply" job was applied to.
  ONWARD_LINKEDIN_CONFIRM_EXTERNAL: ({ url }) => linkedInStage(url) === "clicked_apply",
  // Indeed My Jobs reports a status change.
  ONWARD_INDEED_STATUS: ({ url }) => indeedMyJobs.test(url),
  // An Indeed posting page reports salary, type and location for later captures.
  ONWARD_INDEED_DETAILS: ({ url }) => indeedJobPage.test(url),
};

export function acceptsPageMessage(type: string, page: SenderPage): boolean {
  return Object.hasOwn(rules, type) && rules[type](page);
}
