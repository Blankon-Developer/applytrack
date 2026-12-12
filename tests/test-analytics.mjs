// Dashboard analytics: metrics computed from the vault data and the rule-based insight report.
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  getApplicationsPerMonth,
  getConversionFunnel,
  getMetrics,
  getPlatformPerformance,
  getStatusDistribution,
} from "../src/analytics/metrics.ts";
import { buildRuleBasedInsights } from "../src/analytics/insight-rules.ts";

const now = new Date();
const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1, 12).toISOString();
const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1, 12).toISOString();

let nextId = 0;
function app(platform, status, appliedAt = thisMonth, extra = {}) {
  const history = extra.history ?? [{ newStatus: "APPLIED" }, ...(status === "APPLIED" ? [] : [{ newStatus: status }])];
  return { id: String(nextId++), platform, status, appliedAt, history, ...extra };
}

let applications = [];
beforeEach(() => {
  applications = [];
  // The metrics read vault data through the dashboard's request helper.
  globalThis.chrome = {
    runtime: { sendMessage: async () => ({ ok: true, value: { applications, reminders: [] } }) },
  };
});

test("metrics count submitted, non-archived applications only", async () => {
  applications = [
    app("Glints", "APPLIED"),
    app("Glints", "INTERVIEW"),
    app("Glints", "OFFER", lastMonth),
    app("JobStreet", "REJECTED", lastMonth),
    app("JobStreet", "NO_INFO"),
    app("JobStreet", "SAVED"),
    app("JobStreet", "CLICKED_APPLY"),
    app("Glints", "ACCEPTED", thisMonth, { archived: true }),
    app("Glints", "APPLIED", thisMonth, { appliedAtUnknown: true }),
  ];
  const metrics = await getMetrics();
  assert.equal(metrics.totalApplications, 6);
  assert.equal(metrics.totalInterviews, 2, "an offer has passed the interview stage");
  assert.equal(metrics.totalOffers, 1);
  assert.equal(metrics.totalRejections, 1);
  assert.equal(metrics.responseRate, 3 / 6);
  assert.equal(metrics.activeApplications, 5);
  assert.equal(metrics.thisMonthApplications, 3);
  assert.equal(metrics.lastMonthApplications, 2);
});

test("platform performance is sorted by volume", async () => {
  applications = [app("Glints", "INTERVIEW"), app("JobStreet", "APPLIED"), app("JobStreet", "REJECTED")];
  assert.deepEqual(await getPlatformPerformance(), [
    {
      platform: "JobStreet",
      applications: 2,
      interviews: 0,
      offers: 0,
      rejections: 1,
      interviewRate: 0,
      offerRate: 0,
    },
    {
      platform: "Glints",
      applications: 1,
      interviews: 1,
      offers: 0,
      rejections: 0,
      interviewRate: 1,
      offerRate: 0,
    },
  ]);
});

test("monthly buckets cover the requested months and skip unknown dates", async () => {
  applications = [
    app("Glints", "INTERVIEW"),
    app("Glints", "APPLIED", lastMonth),
    app("Glints", "APPLIED", "2000-01-01T00:00:00.000Z"),
    app("Glints", "APPLIED", thisMonth, { appliedAtUnknown: true }),
  ];
  const months = await getApplicationsPerMonth(3);
  assert.equal(months.length, 3);
  assert.deepEqual(
    months.map(({ applications, interviews }) => [applications, interviews]),
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
  );
});

test("the funnel counts every stage an application has reached", async () => {
  applications = [
    app("Glints", "INTERVIEW", thisMonth, { history: [{ newStatus: "APPLIED" }, { newStatus: "HR_SCREENING" }] }),
    app("Glints", "APPLIED"),
  ];
  const funnel = Object.fromEntries((await getConversionFunnel()).map(({ stage, count }) => [stage, count]));
  assert.equal(funnel.APPLIED, 2);
  assert.equal(funnel.HR_SCREENING, 1);
  assert.equal(funnel.INTERVIEW, 1);
  assert.equal(funnel.OFFER, 0);
});

test("the status distribution lists only statuses in use", async () => {
  applications = [app("Glints", "APPLIED"), app("Glints", "APPLIED"), app("Glints", "SAVED")];
  assert.deepEqual(await getStatusDistribution(), [
    { status: "SAVED", label: "Saved", count: 1 },
    { status: "APPLIED", label: "Applied", count: 2 },
  ]);
});

const emptySnapshot = {
  metrics: {
    totalApplications: 0,
    totalInterviews: 0,
    totalOffers: 0,
    totalTechnicalTests: 0,
    totalRejections: 0,
    interviewRate: 0,
    offerRate: 0,
    responseRate: 0,
    activeApplications: 0,
    thisMonthApplications: 0,
    lastMonthApplications: 0,
  },
  platforms: [],
  monthly: [],
  funnel: [],
};

test("insights for an empty vault only report volume", () => {
  const report = buildRuleBasedInsights(emptySnapshot);
  assert.deepEqual(report.insights, ["You applied to 0 jobs this month, 0 more than last month."]);
  assert.deepEqual(report.recommendations, []);
  assert.equal(report.generatedBy, "rules");
});

test("insights flag a low interview rate, the best platform and the biggest drop-off", () => {
  const platform = (name, applications, interviewRate) => ({
    platform: name,
    applications,
    interviews: 0,
    offers: 0,
    rejections: 0,
    interviewRate,
    offerRate: 0,
  });
  const stage = (stage, label, count) => ({ stage, label, count, rate: 0 });
  const report = buildRuleBasedInsights({
    ...emptySnapshot,
    metrics: { ...emptySnapshot.metrics, totalApplications: 20, interviewRate: 0.05, thisMonthApplications: 2 },
    platforms: [platform("Glints", 10, 0.2), platform("JobStreet", 10, 0)],
    monthly: [{ month: "Nov 26", applications: 20, interviews: 1 }],
    funnel: [stage("APPLIED", "Applied", 20), stage("HR_SCREENING", "HR screening", 2)],
  });
  assert.deepEqual(report.insights, [
    "You applied to 2 jobs this month, 2 more than last month.",
    "Interview rate is 5% — below the ~10-20% typical range.",
    "Glints converts best: 20% interview rate over 10 applications.",
    "Biggest drop-off: Applied → HR screening (90% of applications stop here).",
  ]);
  assert.equal(report.recommendations.length, 4);
  assert.match(report.recommendations[1], /Prioritize Glints/);
  assert.match(report.recommendations[2], /Reduce time on JobStreet/);
  assert.match(report.recommendations[3], /resume keywords/);
});
