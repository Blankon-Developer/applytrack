// Syncing application history from an open job board tab, and retrying a sync that could not read it.
import test, { beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { boards } from "../src/job-boards/platforms.mjs";
import { loadWorker, resetWorker, setUpVault } from "./support/worker.mjs";

const worker = await loadWorker();
const realFetch = globalThis.fetch;
const fetched = [];
beforeEach(async () => {
  await resetWorker();
  fetched.length = 0;
  // Posting pages are never reachable in tests; detail lookups must fail quietly.
  globalThis.fetch = async (url) => {
    fetched.push(String(url));
    return new Response("", { status: 404 });
  };
});
after(() => {
  globalThis.fetch = realFetch;
});

const applications = async () => (await worker.request("read")).applications;
const sync = (input) => worker.request("sync-board", input);
const kalibrrJob = {
  id: "123456",
  companyCode: "example",
  slug: "backend-engineer",
  jobTitle: "Backend Engineer",
  companyName: "Example",
  appliedAt: "2026-11-02T00:00:00.000Z",
};

test("a sync needs an unlocked vault, board access and the board in the tab", async () => {
  const tab = worker.addTab({ url: "https://www.kalibrr.id/my-applications" });
  await assert.rejects(sync({ platform: "Kalibrr", tabId: tab.id }), /Unlock ApplyTrack/);
  await setUpVault(worker);
  await assert.rejects(sync({ platform: "Kalibrr", tabId: tab.id }), /Grant access/);
  worker.grant(boards.Kalibrr);
  await assert.rejects(sync({ platform: "Glints", tabId: tab.id }), /Grant access/);
  worker.grant(boards.Glints);
  await assert.rejects(sync({ platform: "Glints", tabId: tab.id }), /active tab changed/);
});

test("a Kalibrr sync saves the applications read from the page", async () => {
  await setUpVault(worker);
  worker.grant(boards.Kalibrr);
  const tab = worker.addTab({ url: "https://www.kalibrr.id/my-applications" });
  worker.chrome.scripting.handler = async () => [{ result: { jobs: [kalibrrJob] } }];

  const summary = await sync({ platform: "Kalibrr", tabId: tab.id });
  assert.equal(summary.created, 1);
  assert.equal(summary.detailsUnavailable, 0);
  const [saved] = await applications();
  assert.equal(saved.jobTitle, "Backend Engineer");
  assert.equal(saved.platform, "Kalibrr");

  assert.equal((await sync({ platform: "Kalibrr", tabId: tab.id })).created, 0, "a second sync changes nothing");
});

test("a failed read is queued and retried when the board tab loads again", async () => {
  await setUpVault(worker);
  worker.grant(boards.Kalibrr);
  const tab = worker.addTab({ url: "https://www.kalibrr.id/my-applications" });
  worker.chrome.scripting.handler = async () => [{ result: { error: "Sign in to Kalibrr." } }];

  await assert.rejects(sync({ platform: "Kalibrr", tabId: tab.id }), /Sign in to Kalibrr/);
  const queued = await sync({ platform: "Kalibrr", tabId: tab.id, retryOnVisit: true });
  assert.deepEqual(queued, { pending: true, reason: "Sign in to Kalibrr." });
  assert.ok(worker.chrome.storage.session.items.has("pending-sync:Kalibrr"));

  worker.chrome.scripting.handler = async () => [{ result: { jobs: [kalibrrJob] } }];
  for (const listener of worker.chrome.tabs.onUpdated.listeners) listener(tab.id, { status: "complete" }, tab);
  await waitFor(async () => (await applications()).length === 1);
  assert.equal(worker.chrome.storage.session.items.has("pending-sync:Kalibrr"), false, "the queue is cleared");
});

test("a failed read is not queued once the vault is locked", async () => {
  await setUpVault(worker);
  worker.grant(boards.Kalibrr);
  const tab = worker.addTab({ url: "https://www.kalibrr.id/my-applications" });
  worker.chrome.scripting.handler = async () => {
    await worker.request("lock");
    return [{ result: { error: "Sign in to Kalibrr." } }];
  };
  await assert.rejects(sync({ platform: "Kalibrr", tabId: tab.id, retryOnVisit: true }), /Sign in to Kalibrr/);
  assert.equal(worker.chrome.storage.session.items.has("pending-sync:Kalibrr"), false);
});

test("rows read before the vault locked are not saved", async () => {
  await setUpVault(worker);
  worker.grant(boards.Kalibrr);
  const tab = worker.addTab({ url: "https://www.kalibrr.id/my-applications" });
  worker.chrome.scripting.handler = async () => {
    await worker.request("lock");
    return [{ result: { jobs: [kalibrrJob] } }];
  };
  await assert.rejects(sync({ platform: "Kalibrr", tabId: tab.id }), /locked or access changed/);
});

test("an Indeed sync looks up only postings still missing details", async () => {
  await setUpVault(worker);
  worker.grant(boards.Indeed);
  const complete = "0123456789abcdef";
  const missing = "fedcba9876543210";
  await worker.request("save-application", {
    jobTitle: "Analyst",
    companyName: "Example",
    platform: "Indeed",
    jobUrl: "https://id.indeed.com/viewjob?jk=" + complete,
    appliedAt: "2026-11-01T00:00:00.000Z",
    status: "APPLIED",
    location: "Jakarta",
    salary: "Rp 9.000.000",
    employmentType: "Full-time",
  });
  const tab = worker.addTab({ url: "https://myjobs.indeed.com/applied" });
  const job = (jobKey, jobTitle) => ({ jobKey, jobTitle, companyName: "Example", status: "APPLIED" });
  worker.chrome.tabs.messageHandler = async (_tabId, message) =>
    message.type === "APPLYTRACK_READ_INDEED_STATUSES"
      ? { jobs: [job(complete, "Analyst"), job(missing, "Engineer")], unknownStatuses: 2 }
      : undefined;

  const summary = await sync({ platform: "Indeed", tabId: tab.id });
  assert.equal(summary.detailsUnavailable, 1, "only the job without saved details is looked up");
  assert.equal(summary.created, 0, "My Jobs rows only update applications that already exist");
  assert.equal(summary.skipped, 3, "the unmatched job and both unknown statuses are skipped");
  assert.ok(fetched.some((url) => url.includes("jk=" + missing)));
  assert.equal(
    fetched.some((url) => url.includes("jk=" + complete)),
    false,
  );
});

async function waitFor(condition) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail("condition was not met");
}
