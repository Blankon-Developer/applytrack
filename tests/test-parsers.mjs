// Turning job board API data into ApplyTrack applications.
import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAppliedJobNode } from "../src/job-boards/parsers/jobstreet.ts";
import { mapPlatformStatus } from "../src/job-boards/parsers/platform.ts";

const at = (dateTimeUtc) => ({ dateTimeUtc });

test("a JobStreet applied job becomes a candidate with its latest status", () => {
  const candidate = normalizeAppliedJobNode({
    applicationRequestId: " request-1 ",
    isActive: false,
    appliedAt: at("2026-11-01T02:00:00Z"),
    events: [
      { status: "Viewed", timestamp: at("2026-11-03T00:00:00Z") },
      { status: "Applied", timestamp: at("2026-11-01T02:00:00Z") },
      { status: "", timestamp: at("2026-11-04T00:00:00Z") },
      { status: "NotSuitable", timestamp: at("not a date") },
    ],
    job: {
      id: " 123 ",
      title: " Engineer ",
      advertiser: { name: "Example" },
      location: { label: "Jakarta" },
      salary: { label: "Rp 8.000.000 per month" },
      workTypes: { label: "Full time" },
    },
  });
  assert.deepEqual(candidate, {
    platform: "JobStreet",
    externalId: "request-1",
    jobExternalId: "123",
    appliedAt: new Date("2026-11-01T02:00:00Z"),
    platformStatus: "Viewed",
    jobTitle: "Engineer",
    companyName: "Example",
    location: "Jakarta",
    salary: "Rp 8.000.000 per month",
    employmentType: "Full time",
    jobUrl: "https://id.jobstreet.com/id/job/123",
    timeline: [
      { status: "Applied", at: new Date("2026-11-01T02:00:00Z") },
      { status: "Viewed", at: new Date("2026-11-03T00:00:00Z") },
    ],
    jobClosed: true,
  });
});

test("a JobStreet job without details falls back to readable placeholders", () => {
  const candidate = normalizeAppliedJobNode({
    events: [{ status: "Applied", timestamp: at("2026-11-01T00:00:00Z") }],
    job: { id: "55" },
  });
  assert.equal(candidate.externalId, "job-55");
  assert.equal(candidate.jobTitle, "JobStreet job 55");
  assert.equal(candidate.companyName, "Unknown Company");
  assert.deepEqual(candidate.appliedAt, new Date("2026-11-01T00:00:00Z"));
  assert.equal(candidate.jobClosed, undefined);
});

test("a JobStreet job needs a numeric id and an application date", () => {
  assert.equal(normalizeAppliedJobNode({ appliedAt: at("2026-11-01T00:00:00Z"), job: { id: "abc" } }), undefined);
  assert.equal(normalizeAppliedJobNode({ appliedAt: at("2026-11-01T00:00:00Z") }), undefined);
  assert.equal(normalizeAppliedJobNode({ job: { id: "55" } }), undefined);
});

test("platform statuses map to ApplyTrack statuses, ignoring case and punctuation", () => {
  assert.equal(mapPlatformStatus("Glints", "IN_REVIEW"), "HR_SCREENING");
  assert.equal(mapPlatformStatus("Glints", "interviewing"), "INTERVIEW");
  assert.equal(mapPlatformStatus("JobStreet", "NotSuitable"), "REJECTED");
  assert.equal(mapPlatformStatus("JobStreet", "Not suitable"), "REJECTED");
  assert.equal(mapPlatformStatus("Kalibrr", "For Interview"), "INTERVIEW");
  assert.equal(mapPlatformStatus("LinkedIn", "clicked-apply"), "CLICKED_APPLY");
});

test("unknown or missing platform statuses stay Applied", () => {
  assert.equal(mapPlatformStatus("Glints", "SOMETHING_NEW"), "APPLIED");
  assert.equal(mapPlatformStatus("JobStreet", undefined), "APPLIED");
  assert.equal(mapPlatformStatus("Kalibrr", null), "APPLIED");
});
