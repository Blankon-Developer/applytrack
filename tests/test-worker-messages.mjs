// Which job board pages may send which messages to the service worker.
// This is the boundary between web pages and the vault, so every rule is pinned here.
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { EXTENSION_ID, IGNORED } from "./support/fake-chrome.mjs";
import { loadWorker, resetWorker } from "./support/worker.mjs";

const worker = await loadWorker();
beforeEach(resetWorker);

const pages = {
  glints: "https://glints.com/id/opportunities/jobs/recommended",
  jobStreet: "https://id.jobstreet.com/id/job/12345",
  jobStreetApplied: "https://id.jobstreet.com/id/my-activity/applied-jobs",
  linkedInJob: "https://www.linkedin.com/jobs/view/12345/",
  linkedInClicked: "https://www.linkedin.com/jobs-tracker/?stage=clicked_apply",
  linkedInApplied: "https://www.linkedin.com/jobs-tracker/?stage=applied",
  indeedJob: "https://id.indeed.com/viewjob?jk=abcdef9876543210",
  indeedWww: "https://www.indeed.com/viewjob?jk=abcdef9876543210",
  indeedApply: "https://smartapply.indeed.com/beta/indeedapply/form/review",
  indeedOtherApply: "https://smartapply.indeed.com/other",
  indeedApplied: "https://myjobs.indeed.com/applied",
  indeedArchived: "https://myjobs.indeed.com/archived",
  kalibrr: "https://www.kalibrr.com/c/example/jobs/123/engineer",
  kalibrrId: "https://www.kalibrr.id/home",
  unsupported: "https://example.com/jobs/1",
  insecure: "http://glints.com/id/opportunities/jobs/recommended",
};

// [message type, pages that may send it]; every other page in `pages` must be ignored.
const rules = [
  [
    "APPLYTRACK_CAPTURE",
    [
      "glints",
      "jobStreet",
      "jobStreetApplied",
      "linkedInJob",
      "linkedInClicked",
      "linkedInApplied",
      "indeedJob",
      "indeedWww",
      "indeedApply",
      "indeedOtherApply",
      "indeedApplied",
      "indeedArchived",
      "kalibrr",
      "kalibrrId",
    ],
  ],
  ["APPLYTRACK_GLINTS_SUBMITTED", ["glints"]],
  ["APPLYTRACK_GLINTS_MODAL_CONFIRM", ["glints"]],
  ["APPLYTRACK_FLOW_READ", ["glints", "jobStreet", "jobStreetApplied", "indeedApply"]],
  ["APPLYTRACK_FLOW_WRITE", ["glints", "jobStreet", "jobStreetApplied", "indeedApply"]],
  ["APPLYTRACK_KALIBRR_SUBMITTED", ["kalibrr", "kalibrrId"]],
  ["APPLYTRACK_LINKEDIN_CONFIRM_EXTERNAL", ["linkedInClicked"]],
  ["APPLYTRACK_INDEED_STATUS", ["indeedApplied", "indeedArchived"]],
  ["APPLYTRACK_INDEED_DETAILS", ["indeedJob", "indeedWww"]],
  ["APPLYTRACK_SYNC_JOBSTREET", ["jobStreet", "jobStreetApplied"]],
  ["APPLYTRACK_UNKNOWN", []],
];

for (const [type, allowed] of rules) {
  test(type + " is only accepted from its job board pages", async () => {
    for (const [name, url] of Object.entries(pages)) {
      const reply = await worker.send({ type }, worker.pageSender(url));
      assert.equal(reply !== IGNORED, allowed.includes(name), `${type} from ${name}`);
    }
  });
}

test("accepted messages are skipped while the job board has no site access", async () => {
  for (const [type, page] of [
    ["APPLYTRACK_CAPTURE", "glints"],
    ["APPLYTRACK_KALIBRR_SUBMITTED", "kalibrr"],
    ["APPLYTRACK_INDEED_DETAILS", "indeedJob"],
    ["APPLYTRACK_FLOW_READ", "jobStreet"],
  ]) {
    assert.deepEqual(await worker.send({ type }, worker.pageSender(pages[page])), { skipped: true }, type);
  }
});

test("JobStreet history rows are only taken from the Applied Jobs page during a sync", async () => {
  const jobs = [{ jobTitle: "Engineer" }];
  assert.deepEqual(await worker.send({ type: "APPLYTRACK_SYNC_JOBSTREET", jobs }, worker.pageSender(pages.jobStreet)), {
    ok: false,
  });
  assert.deepEqual(
    await worker.send({ type: "APPLYTRACK_SYNC_JOBSTREET", jobs }, worker.pageSender(pages.jobStreetApplied)),
    { ok: false },
  );
});

test("messages from subframes, other extensions, tabless senders or without a type are ignored", async () => {
  const message = { type: "APPLYTRACK_CAPTURE" };
  const sender = worker.pageSender(pages.glints);
  assert.equal(await worker.send(message, { ...sender, frameId: 1 }), IGNORED);
  assert.equal(await worker.send(message, { ...sender, id: "another-extension" }), IGNORED);
  assert.equal(await worker.send(message, { ...sender, tab: undefined }), IGNORED);
  assert.equal(await worker.send({ type: 1 }, sender), IGNORED);
  assert.equal(await worker.send(null, sender), IGNORED);
  assert.equal(sender.id, EXTENSION_ID);
});
