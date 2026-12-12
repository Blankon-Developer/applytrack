// Dashboard requests to the service worker: vault setup, locking, password changes and data edits.
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { IGNORED } from "./support/fake-chrome.mjs";
import { loadWorker, PASSWORD, RECOVERY_CODE, resetWorker, setUpVault } from "./support/worker.mjs";

const worker = await loadWorker();
beforeEach(resetWorker);

const application = (fields = {}) => ({
  jobTitle: "Backend Engineer",
  companyName: "Example",
  platform: "Glints",
  jobUrl: "https://glints.com/id/opportunities/jobs/backend/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0",
  appliedAt: "2026-11-01T00:00:00.000Z",
  status: "APPLIED",
  ...fields,
});

test("requests are refused until the vault is set up", async () => {
  assert.deepEqual(await worker.request("status"), { configured: false, unlocked: false });
  await assert.rejects(worker.request("read"), /Set up ApplyTrack first/);
  await assert.rejects(worker.request("unlock", { password: PASSWORD }), /Set up ApplyTrack first/);
});

test("setup creates an unlocked vault and cannot run twice", async () => {
  await setUpVault(worker);
  assert.deepEqual(await worker.request("status"), { configured: true, unlocked: true });
  const data = await worker.request("read");
  assert.deepEqual(data.applications, []);
  assert.equal(data.settings.lockMinutes, 15);
  assert.ok(worker.alarms.has("vault-lock"));
  await assert.rejects(worker.request("setup", { password: PASSWORD, code: RECOVERY_CODE }), /already set up/);
});

test("setup rejects a short password or an incomplete recovery code", async () => {
  await assert.rejects(worker.request("setup", { password: "short", code: RECOVERY_CODE }), /between 8 and 256/);
  await assert.rejects(worker.request("setup", { password: PASSWORD, code: "1234" }), /complete recovery code/);
  assert.deepEqual(await worker.request("status"), { configured: false, unlocked: false });
});

test("only trusted extension pages can send vault requests", async () => {
  await setUpVault(worker);
  const message = { type: "vault-request", action: "read" };
  assert.equal(await worker.send(message, worker.extensionSender("other.html")), IGNORED);
  assert.equal(await worker.send(message, { ...worker.extensionSender("dashboard.html"), id: "other" }), IGNORED);
  assert.equal(await worker.send(message, worker.pageSender("https://glints.com/id")), IGNORED);
  for (const page of ["dashboard.html", "popup.html", "vault.html", "capture-panel.html"]) {
    assert.equal((await worker.send(message, worker.extensionSender(page))).ok, true, page);
  }
  const withQuery = {
    ...worker.extensionSender("dashboard.html"),
    url: worker.chrome.runtime.getURL("dashboard.html#/x"),
  };
  assert.equal((await worker.send(message, withQuery)).ok, true);
});

test("locking hides data until the right password is entered", async () => {
  await setUpVault(worker);
  await worker.request("lock");
  assert.deepEqual(await worker.request("status"), { configured: true, unlocked: false });
  await assert.rejects(worker.request("read"), /Unlock ApplyTrack to continue/);
  await assert.rejects(worker.request("unlock", { password: "wrong password" }), /Incorrect password/);
  await worker.request("unlock", { password: PASSWORD });
  assert.deepEqual((await worker.request("read")).applications, []);
  assert.ok(worker.sentMessages.some((message) => message.type === "vault-changed" && message.kind === "unlock"));
});

test("repeated wrong passwords are throttled", async () => {
  await setUpVault(worker);
  await worker.request("lock");
  const errors = [];
  for (let attempt = 0; attempt < 7; attempt++) {
    errors.push(await worker.request("unlock", { password: "wrong password" }).catch((error) => error.message));
  }
  assert.deepEqual(errors.slice(0, 6), Array(6).fill("Incorrect password."));
  assert.match(errors[6], /^Too many attempts\. Try again in 2 seconds\.$/);
  await assert.rejects(worker.request("unlock", { password: PASSWORD }), /Too many attempts/);
});

test("the session expires when its lock time passes", async () => {
  await setUpVault(worker);
  const state = worker.chrome.storage.session.items.get("vaultSession");
  worker.chrome.storage.session.items.set("vaultSession", { ...state, expiresAt: Date.now() - 1 });
  assert.deepEqual(await worker.request("status"), { configured: true, unlocked: false });
  assert.equal(worker.chrome.storage.session.items.has("vaultSession"), false);
});

test("saving, editing and deleting an application", async () => {
  await setUpVault(worker);
  const { id } = await worker.request("save-application", application());
  let [saved] = (await worker.request("read")).applications;
  assert.equal(saved.id, id);
  assert.equal(saved.history.length, 1);
  assert.equal(saved.statusManual, false);

  assert.deepEqual(await worker.request("save-application", application({ jobTitle: "Copy" })), { duplicate: id });

  await worker.request("save-application", { ...saved, status: "INTERVIEW", statusNote: "Call on Monday" });
  [saved] = (await worker.request("read")).applications;
  assert.equal(saved.status, "INTERVIEW");
  assert.equal(saved.statusManual, true);
  assert.equal(saved.history.at(-1).note, "Call on Monday");

  await worker.request("add-reminder", { applicationId: id, dueAt: "2026-11-05T00:00:00.000Z", message: "Follow up" });
  await worker.request("delete-application", { id });
  const data = await worker.request("read");
  assert.deepEqual(data.applications, []);
  assert.deepEqual(data.reminders, []);
});

test("bulk actions validate the selection and update or delete applications", async () => {
  await setUpVault(worker);
  const first = await worker.request("save-application", application());
  const second = await worker.request(
    "save-application",
    application({ platform: "Others", jobUrl: "https://example.com/jobs/2" }),
  );
  await assert.rejects(worker.request("bulk-applications", { ids: [], action: "delete" }), /Select valid/);
  await assert.rejects(worker.request("bulk-applications", { ids: [first.id], action: "archive" }), /Select valid/);
  await assert.rejects(
    worker.request("bulk-applications", { ids: [first.id], action: "status", status: "MAYBE" }),
    /valid status/,
  );
  const ids = [first.id, second.id];
  assert.deepEqual(await worker.request("bulk-applications", { ids, action: "status", status: "REJECTED" }), {
    updated: 2,
  });
  assert.deepEqual(await worker.request("bulk-applications", { ids, action: "status", status: "REJECTED" }), {
    updated: 0,
  });
  assert.deepEqual(await worker.request("bulk-applications", { ids: [first.id], action: "delete" }), { deleted: 1 });
  assert.deepEqual(
    (await worker.request("read")).applications.map(({ id }) => id),
    [second.id],
  );
});

test("settings and auto-capture are validated", async () => {
  await setUpVault(worker);
  await assert.rejects(worker.request("settings", { lockMinutes: 7 }), /valid lock duration/);
  await worker.request("settings", { lockMinutes: null, notifications: true });
  assert.deepEqual((await worker.request("read")).settings, { lockMinutes: null, notifications: true });
  assert.equal(worker.alarms.has("vault-lock"), false);

  await assert.rejects(worker.request("auto-capture", { platform: "Glints", enabled: true }), /Grant access/);
  await assert.rejects(worker.request("auto-capture", { platform: "Monster", enabled: false }), /Grant access/);
  worker.grant(["https://*.glints.com/*"]);
  await worker.request("auto-capture", { platform: "Glints", enabled: true });
  assert.deepEqual((await worker.request("read")).settings.autoCapture, { Glints: true });
});

test("the recovery code resets the password and replaces the code", async () => {
  await setUpVault(worker);
  await worker.request("lock");
  const newCode = "FFFF-EEEE-DDDD-CCCC-BBBB-AAAA-9999-8888";
  await assert.rejects(
    worker.request("recover", { oldCode: RECOVERY_CODE, code: RECOVERY_CODE, password: "new password" }),
    /different recovery code/,
  );
  await worker.request("recover", { oldCode: RECOVERY_CODE, code: newCode, password: "new password" });
  assert.equal((await worker.request("status")).unlocked, true);
  await worker.request("lock");
  await assert.rejects(worker.request("unlock", { password: PASSWORD }), /Incorrect password/);
  await worker.request("unlock", { password: "new password" });
  await worker.request("lock");
  await assert.rejects(
    worker.request("recover", { oldCode: RECOVERY_CODE, code: newCode, password: "other password" }),
    /Incorrect recovery code/,
  );
});

test("changing the password requires the current one", async () => {
  await setUpVault(worker);
  await assert.rejects(
    worker.request("change-password", { currentPassword: "wrong password", password: "next password" }),
    /Incorrect password/,
  );
  await worker.request("change-password", { currentPassword: PASSWORD, password: "next password" });
  await worker.request("lock");
  await worker.request("unlock", { password: "next password" });
});

test("reset requires typing DELETE and removes the vault", async () => {
  await setUpVault(worker);
  await assert.rejects(worker.request("reset", { confirmation: "delete" }), /Type DELETE/);
  await worker.request("reset", { confirmation: "DELETE" });
  assert.deepEqual(await worker.request("status"), { configured: false, unlocked: false });
});

test("the capture panel can only be read from the capture panel page", async () => {
  await setUpVault(worker);
  await assert.rejects(worker.request("capture-panel-read", {}), /Open the capture panel first/);
  const panel = (query) => worker.extensionSender("capture-panel.html" + query);
  const send = (query) => worker.send({ type: "vault-request", action: "capture-panel-read" }, panel(query));
  assert.match((await send("?tabId=abc")).error, /Open Capture this job from the job tab/);

  const tab = worker.addTab({ url: "https://www.kalibrr.com/c/example/jobs/123/engineer" });
  worker.chrome.scripting.handler = async () => [{ result: { platform: "Kalibrr", jobTitle: "Engineer" } }];
  assert.deepEqual((await send("?tabId=" + tab.id)).value, {
    draft: { platform: "Kalibrr", jobTitle: "Engineer" },
    tabId: tab.id,
  });

  worker.chrome.scripting.handler = async () => {
    throw new Error("Cannot access contents of the page");
  };
  assert.match((await send("?tabId=" + tab.id)).value.warning, /Could not read this page/);
});
