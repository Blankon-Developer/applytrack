// Multi-page apply flows: the job a user started applying to is remembered per tab and handed to the
// form tab it opens; Glints submissions are confirmed against the Glints API or the page.
import test, { beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { boards } from "../src/job-boards/platforms.mjs";
import { loadWorker, PASSWORD, resetWorker, setUpVault } from "./support/worker.mjs";

const worker = await loadWorker();
const realFetch = globalThis.fetch;
let respond;
beforeEach(async () => {
  await resetWorker();
  respond = () => new Response("", { status: 404 });
  globalThis.fetch = async (url) => respond(String(url));
});
after(() => {
  globalThis.fetch = realFetch;
});

async function enableAutoCapture(platform) {
  worker.grant(boards[platform]);
  await worker.request("auto-capture", { platform, enabled: true });
}

const jobUrl = "https://id.jobstreet.com/id/job/123";
const inAnHour = () => Date.now() + 60 * 60_000;
const write = (sender, payload) => worker.send({ type: "APPLYTRACK_FLOW_WRITE", payload }, sender);
const read = (sender) => worker.send({ type: "APPLYTRACK_FLOW_READ" }, sender);

test("a tab can store, read and clear its own apply flow", async () => {
  await setUpVault(worker);
  await enableAutoCapture("JobStreet");
  const tab = worker.pageSender(jobUrl);
  const payload = { jobUrl, jobTitle: "Engineer", expiresAt: inAnHour() };
  assert.deepEqual(await write(tab, payload), { ok: true });

  const stored = worker.chrome.storage.session.items.get("apply-flow:" + tab.tab.id);
  assert.equal(JSON.stringify(stored).includes("Engineer"), false, "flows are stored encrypted");
  assert.deepEqual(await read(tab), { ok: true, payload });

  assert.deepEqual(await write(tab, undefined), { ok: true });
  assert.deepEqual(await read(tab), { skipped: true });
});

test("flows are refused when the job, expiry or size is not valid", async () => {
  await setUpVault(worker);
  await enableAutoCapture("JobStreet");
  const tab = worker.pageSender(jobUrl);
  const invalid = [
    { jobUrl: "https://glints.com/id/opportunities/jobs/x", expiresAt: inAnHour() },
    { jobUrl, expiresAt: Date.now() - 1 },
    { jobUrl, expiresAt: Date.now() + 3 * 60 * 60_000 },
    { jobUrl, expiresAt: "soon" },
    { jobUrl, expiresAt: inAnHour(), notes: "x".repeat(5000) },
  ];
  for (const payload of invalid) assert.deepEqual(await write(tab, payload), { skipped: true });
});

test("locking forgets every apply flow", async () => {
  await setUpVault(worker);
  await enableAutoCapture("JobStreet");
  const tab = worker.pageSender(jobUrl);
  await write(tab, { jobUrl, expiresAt: inAnHour() });
  await worker.request("lock");
  await worker.request("unlock", { password: PASSWORD });
  assert.deepEqual(await read(tab), { skipped: true });
});

test("closing a tab forgets its apply flow", async () => {
  await setUpVault(worker);
  await enableAutoCapture("JobStreet");
  const tab = worker.pageSender(jobUrl);
  await write(tab, { jobUrl, expiresAt: inAnHour() });
  for (const listener of worker.chrome.tabs.onRemoved.listeners) listener(tab.tab.id);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(worker.chrome.storage.session.items.has("apply-flow:" + tab.tab.id), false);
});

test("a JobStreet form tab takes over the flow of the job tab that opened it, once", async () => {
  await setUpVault(worker);
  await enableAutoCapture("JobStreet");
  const jobTab = worker.pageSender(jobUrl);
  const payload = { jobUrl, expiresAt: inAnHour(), handoff: true };
  await write(jobTab, payload);

  const otherJob = worker.pageSender("https://id.jobstreet.com/id/job/999/apply", { openerTabId: jobTab.tab.id });
  assert.deepEqual(await read(otherJob), { skipped: true }, "a form for another job does not take the flow");

  const form = worker.pageSender("https://id.jobstreet.com/id/job/123/apply", { openerTabId: jobTab.tab.id });
  assert.deepEqual(await read(form), { ok: true, payload });
  assert.equal(worker.chrome.storage.session.items.has("apply-flow:" + jobTab.tab.id), false);
  assert.equal(worker.chrome.storage.session.items.get("apply-flow:" + form.tab.id).handoff, false);

  const second = worker.pageSender("https://id.jobstreet.com/id/job/123/apply", { openerTabId: jobTab.tab.id });
  assert.deepEqual(await read(second), { skipped: true });
});

test("a flow without handoff, or offered by two tabs, is not handed over", async () => {
  await setUpVault(worker);
  await enableAutoCapture("JobStreet");
  const first = worker.pageSender(jobUrl);
  const second = worker.pageSender(jobUrl);
  await write(first, { jobUrl, expiresAt: inAnHour() });
  const form = () => worker.pageSender("https://id.jobstreet.com/id/job/123/apply");
  assert.deepEqual(await read(form()), { skipped: true });

  await write(first, { jobUrl, expiresAt: inAnHour(), handoff: true });
  await write(second, { jobUrl, expiresAt: inAnHour(), handoff: true });
  assert.deepEqual(await read(form()), { skipped: true });
});

const jobId = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
const applicationId = "11111111-2222-4333-8444-555555555555";
const companyId = "127a6222-8420-4ab2-bc12-62aad2978cda";
const recommended = "https://glints.com/id/opportunities/jobs/recommended";

test("a Glints submission is confirmed from the page when the API does not answer", async () => {
  await setUpVault(worker);
  await enableAutoCapture("Glints");
  const details = {
    jobUrl: "https://glints.com/id/jobs/" + jobId,
    platform: "Glints",
    jobTitle: "Engineer",
    companyName: "Example",
  };
  worker.chrome.scripting.handler = async ({ func, args }) => {
    assert.equal(func.name, "readGlintsCaptureDetails");
    assert.equal(args[0], jobId);
    return [{ result: details }];
  };
  const message = { type: "APPLYTRACK_GLINTS_SUBMITTED", jobId, applicationId, appliedAt: new Date().toISOString() };
  const reply = await worker.send(message, worker.pageSender(recommended));
  assert.equal(reply.summary.created, 1);
  assert.equal((await worker.request("read")).applications[0].jobTitle, "Engineer");

  assert.deepEqual(await worker.send({ ...message, jobId: "not-a-uuid" }, worker.pageSender(recommended)), {
    skipped: true,
  });
  worker.chrome.scripting.handler = async () => [{ result: { ...details, jobUrl: "https://glints.com/id/jobs/x" } }];
  assert.deepEqual(await worker.send(message, worker.pageSender(recommended)), { skipped: true });
});

test("a Glints apply modal confirmation is matched to the latest application in the API", async () => {
  await setUpVault(worker);
  await enableAutoCapture("Glints");
  const observedAt = new Date().toISOString();
  const job = { id: jobId, title: "Engineer", CompanyId: companyId, company: { id: companyId, name: "Example" } };
  respond = (url) => {
    if (url.includes("/api/me/applications?")) {
      return Response.json({ data: [{ id: applicationId, createdAt: observedAt, status: "NEW", links: { job } }] });
    }
    if (url.includes("/api/me/applications/" + applicationId)) {
      return Response.json({ data: { id: applicationId, createdAt: observedAt, status: "NEW", job } });
    }
    return new Response("", { status: 404 });
  };
  const message = { type: "APPLYTRACK_GLINTS_MODAL_CONFIRM", jobTitle: "Engineer", companyName: "Example", observedAt };
  const reply = await worker.send(message, worker.pageSender(recommended));
  assert.equal(reply.summary?.created, 1, JSON.stringify(reply));

  const stale = { ...message, observedAt: new Date(Date.now() - 60_000).toISOString() };
  assert.deepEqual(await worker.send(stale, worker.pageSender(recommended)), { skipped: true });
  assert.deepEqual(await worker.send(message, worker.pageSender("https://glints.com/id/opportunities/jobs/explore")), {
    skipped: true,
  });
});
