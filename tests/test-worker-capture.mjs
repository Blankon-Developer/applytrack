// Applications recorded from job board pages: manual capture, auto-capture and status updates.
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
  // Posting pages are never reachable in tests; lookups must fail quietly.
  globalThis.fetch = async (url) => {
    fetched.push(String(url));
    return new Response("", { status: 404 });
  };
});
after(() => {
  globalThis.fetch = realFetch;
});

async function enableAutoCapture(platform) {
  worker.grant(boards[platform]);
  await worker.request("auto-capture", { platform, enabled: true });
}

const applications = async () => (await worker.request("read")).applications;
const glintsUrl = "https://glints.com/id/opportunities/jobs/backend/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
const capture = (url, payload) => worker.send({ type: "APPLYTRACK_CAPTURE", payload }, worker.pageSender(url));

test("capture is skipped while locked, without site access, or with auto-capture off", async () => {
  const payload = { jobTitle: "Engineer", companyName: "Example", jobUrl: glintsUrl };
  assert.deepEqual(await capture(glintsUrl, payload), { skipped: true });

  await setUpVault(worker);
  assert.deepEqual(await capture(glintsUrl, payload), { skipped: true });
  worker.grant(boards.Glints);
  assert.deepEqual(await capture(glintsUrl, payload), { skipped: true });
  await worker.request("auto-capture", { platform: "Glints", enabled: true });
  await worker.request("lock");
  assert.deepEqual(await capture(glintsUrl, payload), { skipped: true });
  assert.equal(worker.chrome.storage.session.items.has("vaultSession"), false);
});

test("capture records an applied job once", async () => {
  await setUpVault(worker);
  await enableAutoCapture("Glints");
  const payload = {
    jobTitle: "Engineer",
    companyName: "Example",
    jobUrl: glintsUrl,
    location: "Jakarta",
    employmentType: "contractor",
  };
  const first = await capture(glintsUrl, payload);
  assert.equal(first.ok, true);
  assert.equal(first.summary.created, 1);
  const second = await capture(glintsUrl, payload);
  assert.equal(second.summary.created, 0);

  const [saved] = await applications();
  assert.equal(saved.platform, "Glints");
  assert.equal(saved.status, "APPLIED");
  assert.equal(saved.source, "EXTENSION");
  assert.equal(saved.location, "Jakarta");
  assert.equal(saved.employmentType, "Contract");
  assert.ok(worker.sentMessages.some((message) => message.type === "vault-changed" && message.kind === "data"));
});

test("auto-capture for one board does not record jobs from another", async () => {
  await setUpVault(worker);
  await enableAutoCapture("Glints");
  worker.grant(boards.Kalibrr);
  const url = "https://www.kalibrr.com/c/example/jobs/123/engineer";
  assert.deepEqual(await capture(url, { jobTitle: "Engineer", companyName: "Example", jobUrl: url }), {
    skipped: true,
  });
});

test("LinkedIn records Clicked Apply first and Applied after the tracker confirms it", async () => {
  await setUpVault(worker);
  await enableAutoCapture("LinkedIn");
  const jobUrl = "https://www.linkedin.com/jobs/view/4242/";
  const clicked = await capture(jobUrl, { jobTitle: "Engineer", companyName: "Example", jobUrl, clickedApply: true });
  assert.equal(clicked.summary.created, 1);
  assert.equal((await applications())[0].status, "CLICKED_APPLY");

  const confirm = await worker.send(
    { type: "APPLYTRACK_LINKEDIN_CONFIRM_EXTERNAL", job: { id: "4242", jobTitle: "Engineer", companyName: "Example" } },
    worker.pageSender("https://www.linkedin.com/jobs-tracker/?stage=clicked_apply"),
  );
  assert.equal(confirm.summary.updated, 1);
  assert.equal((await applications())[0].status, "APPLIED");
});

test("a Kalibrr submission is recorded and its location is read from the posting", async () => {
  await setUpVault(worker);
  await enableAutoCapture("Kalibrr");
  worker.chrome.scripting.handler = async ({ func, args }) => {
    assert.equal(func.name, "readKalibrrPostingLocation");
    assert.deepEqual(args, ["https://www.kalibrr.com", "777"]);
    return [{ result: "  Jakarta Selatan  " }];
  };
  const job = {
    id: "777",
    companyCode: "example",
    slug: "engineer",
    appliedAt: "2026-11-01T00:00:00.000Z",
    jobTitle: "Engineer",
    companyName: "Example",
    platformStatus: "Application Complete",
  };
  const reply = await worker.send(
    { type: "APPLYTRACK_KALIBRR_SUBMITTED", job },
    worker.pageSender("https://www.kalibrr.com/c/example/jobs/777/engineer"),
  );
  assert.deepEqual(Object.keys(reply).sort(), ["ok", "summary"]);
  assert.equal(reply.summary.created, 1);
  const [saved] = await applications();
  assert.equal(saved.jobUrl, "https://www.kalibrr.id/c/example/jobs/777/engineer");
  assert.equal(saved.location, "Jakarta Selatan");
});

test("Indeed details are cached encrypted and fill gaps in captured Indeed jobs", async () => {
  await setUpVault(worker);
  await enableAutoCapture("Indeed");
  const jobKey = "abcdef9876543210";
  const jobUrl = "https://id.indeed.com/viewjob?jk=" + jobKey;
  const page = worker.pageSender(jobUrl);

  const captured = await capture(jobUrl, { jobTitle: "Engineer", companyName: "Example", jobUrl });
  assert.equal(captured.summary.created, 1);
  assert.ok(
    fetched.some((url) => url.includes("jk=" + jobKey)),
    "looks up the posting for missing details",
  );

  const details = { type: "APPLYTRACK_INDEED_DETAILS", jobKey, salary: "Rp 9.000.000", employmentType: "Full-time" };
  assert.deepEqual(await worker.send({ ...details, jobKey: "not-a-key" }, page), { skipped: true });
  assert.deepEqual(await worker.send({ type: "APPLYTRACK_INDEED_DETAILS", jobKey }, page), { skipped: true });
  assert.deepEqual(await worker.send(details, page), { ok: true });

  const cached = worker.chrome.storage.session.items.get("indeedDetails");
  assert.ok(cached, "details are cached for the session");
  assert.equal(JSON.stringify(cached).includes("9.000.000"), false, "cached details are encrypted");

  const [saved] = await applications();
  assert.equal(saved.salary, "Rp 9.000.000");
  assert.equal(saved.employmentType, "Full-time");
});

test("Indeed My Jobs status updates change an existing application", async () => {
  await setUpVault(worker);
  await enableAutoCapture("Indeed");
  const jobKey = "0123456789abcdef";
  await worker.request("save-application", {
    jobTitle: "Engineer",
    companyName: "Example",
    platform: "Indeed",
    jobUrl: "https://www.indeed.com/viewjob?jk=" + jobKey,
    appliedAt: "2026-11-01T00:00:00.000Z",
    status: "APPLIED",
  });
  const reply = await worker.send(
    {
      type: "APPLYTRACK_INDEED_STATUS",
      job: { jobKey, status: "INTERVIEW", jobTitle: "Engineer", companyName: "Example" },
    },
    worker.pageSender("https://myjobs.indeed.com/applied"),
  );
  assert.equal(reply.summary.updated, 1);
  assert.equal((await applications())[0].status, "INTERVIEW");

  const unknown = await worker.send(
    { type: "APPLYTRACK_INDEED_STATUS", job: { jobKey: "fedcba9876543210", status: "INTERVIEW" } },
    worker.pageSender("https://myjobs.indeed.com/applied"),
  );
  assert.equal(unknown.summary.created, 0, "status updates never create applications");
});

test("a JobStreet capture formats the salary and looks up missing posting details", async () => {
  await setUpVault(worker);
  await enableAutoCapture("JobStreet");
  const jobUrl = "https://id.jobstreet.com/id/job/987654";
  const reply = await capture(jobUrl, {
    jobTitle: "Engineer",
    companyName: "Example",
    jobUrl,
    salary: "Rp 8.000.000 – Rp 10.000.000 per month",
  });
  assert.equal(reply.summary.created, 1);
  assert.deepEqual(Object.keys(reply).sort(), ["ok", "summary"]);
  assert.ok(fetched.includes("https://id.jobstreet.com/id/job/987654"));
  assert.match((await applications())[0].salary, /8\.000\.000/);
});

test("a JobStreet capture is completed from its posting page while the session is unchanged", async () => {
  await setUpVault(worker);
  await enableAutoCapture("JobStreet");
  const job = {
    id: "555",
    workTypes: { label: "Full time" },
    location: { label: "Bandung" },
    salary: { label: "Rp 7jt" },
  };
  globalThis.fetch = async (url) => {
    fetched.push(String(url));
    const state = JSON.stringify({ jobdetails: { result: { job } } });
    return new Response("<script>window.SEEK_REDUX_DATA = " + state + ";</script>");
  };
  const jobUrl = "https://id.jobstreet.com/id/job/555";
  await capture(jobUrl, { jobTitle: "Engineer", companyName: "Example", jobUrl, location: "Jakarta" });
  const [saved] = await applications();
  assert.equal(saved.employmentType, "Full time");
  assert.equal(saved.salary, "Rp 7jt");
  assert.equal(saved.location, "Jakarta", "details from the page are kept");
});
