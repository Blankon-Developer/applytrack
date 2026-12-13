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
    "ONWARD_CAPTURE",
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
  ["ONWARD_GLINTS_SUBMITTED", ["glints"]],
  ["ONWARD_GLINTS_MODAL_CONFIRM", ["glints"]],
  ["ONWARD_FLOW_READ", ["glints", "jobStreet", "jobStreetApplied", "indeedApply"]],
  ["ONWARD_FLOW_WRITE", ["glints", "jobStreet", "jobStreetApplied", "indeedApply"]],
  ["ONWARD_KALIBRR_SUBMITTED", ["kalibrr", "kalibrrId"]],
  ["ONWARD_LINKEDIN_CONFIRM_EXTERNAL", ["linkedInClicked"]],
  ["ONWARD_INDEED_STATUS", ["indeedApplied", "indeedArchived"]],
  ["ONWARD_INDEED_DETAILS", ["indeedJob", "indeedWww"]],
  ["ONWARD_SYNC_JOBSTREET", ["jobStreet", "jobStreetApplied"]],
  ["ONWARD_UNKNOWN", []],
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
    ["ONWARD_CAPTURE", "glints"],
    ["ONWARD_KALIBRR_SUBMITTED", "kalibrr"],
    ["ONWARD_INDEED_DETAILS", "indeedJob"],
    ["ONWARD_FLOW_READ", "jobStreet"],
  ]) {
    assert.deepEqual(await worker.send({ type }, worker.pageSender(pages[page])), { skipped: true }, type);
  }
});

test("JobStreet history rows are only taken from the Applied Jobs page during a sync", async () => {
  const jobs = [{ jobTitle: "Engineer" }];
  assert.deepEqual(await worker.send({ type: "ONWARD_SYNC_JOBSTREET", jobs }, worker.pageSender(pages.jobStreet)), {
    ok: false,
  });
  assert.deepEqual(
    await worker.send({ type: "ONWARD_SYNC_JOBSTREET", jobs }, worker.pageSender(pages.jobStreetApplied)),
    { ok: false },
  );
});

test("messages from subframes, other extensions, tabless senders or without a type are ignored", async () => {
  const message = { type: "ONWARD_CAPTURE" };
  const sender = worker.pageSender(pages.glints);
  assert.equal(await worker.send(message, { ...sender, frameId: 1 }), IGNORED);
  assert.equal(await worker.send(message, { ...sender, id: "another-extension" }), IGNORED);
  assert.equal(await worker.send(message, { ...sender, tab: undefined }), IGNORED);
  assert.equal(await worker.send({ type: 1 }, sender), IGNORED);
  assert.equal(await worker.send(null, sender), IGNORED);
  assert.equal(sender.id, EXTENSION_ID);
});
