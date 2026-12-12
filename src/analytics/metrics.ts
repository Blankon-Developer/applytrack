import type { ApplicationRecord } from "../applications/types.ts";
import {
  type ApplicationStatus,
  INTERVIEW_STAGE_STATUSES,
  OFFER_STAGE_STATUSES,
  STATUS_LABEL,
  STATUS_PIPELINE,
} from "../applications/status.ts";
import { readData } from "../ui/data.ts";

const inStatus = (row: ApplicationRecord, list: readonly ApplicationStatus[]) => list.includes(row.status);
const count = (apps: ApplicationRecord[], list: readonly ApplicationStatus[]) =>
  apps.filter((row) => inStatus(row, list)).length;
const ratio = (n: number, d: number) => (d ? n / d : 0);

async function entries() {
  return (await readData()).applications.filter((app) => !app.archived);
}

async function submitted() {
  return (await entries()).filter((app) => !inStatus(app, ["SAVED", "CLICKED_APPLY"]));
}

export async function getMetrics() {
  const apps = await submitted();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
  const totalInterviews = count(apps, INTERVIEW_STAGE_STATUSES);
  const totalOffers = count(apps, OFFER_STAGE_STATUSES);
  return {
    totalApplications: apps.length,
    totalInterviews,
    totalOffers,
    totalTechnicalTests: count(apps, ["TECHNICAL_TEST"]),
    totalRejections: count(apps, ["REJECTED"]),
    interviewRate: ratio(totalInterviews, apps.length),
    offerRate: ratio(totalOffers, apps.length),
    responseRate: ratio(apps.length - count(apps, ["APPLIED", "NO_INFO"]), apps.length),
    activeApplications: apps.length - count(apps, ["ACCEPTED", "REJECTED", "WITHDRAWN"]),
    thisMonthApplications: apps.filter((app) => !app.appliedAtUnknown && Date.parse(app.appliedAt) >= monthStart)
      .length,
    lastMonthApplications: apps.filter((app) => {
      const at = Date.parse(app.appliedAt);
      return !app.appliedAtUnknown && at >= lastMonthStart && at < monthStart;
    }).length,
  };
}

export async function getPlatformPerformance() {
  const grouped = new Map<string, ApplicationRecord[]>();
  for (const app of await submitted()) {
    const group = grouped.get(app.platform) ?? [];
    group.push(app);
    grouped.set(app.platform, group);
  }
  return [...grouped]
    .map(([platform, apps]) => {
      const interviews = count(apps, INTERVIEW_STAGE_STATUSES);
      const offers = count(apps, OFFER_STAGE_STATUSES);
      return {
        platform,
        applications: apps.length,
        interviews,
        offers,
        rejections: count(apps, ["REJECTED"]),
        interviewRate: ratio(interviews, apps.length),
        offerRate: ratio(offers, apps.length),
      };
    })
    .sort((a, b) => b.applications - a.applications);
}

const monthKey = (date: Date) => date.getFullYear() * 12 + date.getMonth();
export async function getApplicationsPerMonth(months = 6) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() - months + 1, 1);
  const data = Array.from({ length: months }, (_, index) => ({
    month: new Date(start.getFullYear(), start.getMonth() + index, 1).toLocaleString("en-GB", {
      month: "short",
      year: "2-digit",
    }),
    applications: 0,
    interviews: 0,
  }));
  for (const app of await submitted()) {
    if (app.appliedAtUnknown) continue;
    const bucket = data[monthKey(new Date(app.appliedAt)) - monthKey(start)];
    if (!bucket) continue;
    bucket.applications++;
    if (inStatus(app, INTERVIEW_STAGE_STATUSES)) bucket.interviews++;
  }
  return data;
}

const dayKey = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
export async function getDailyActivity(days = 168) {
  const counts = new Map<string, number>();
  for (const app of await submitted()) {
    if (app.appliedAtUnknown) continue;
    const key = dayKey(new Date(app.appliedAt));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const today = new Date();
  return Array.from({ length: days }, (_, index) => {
    const key = dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - days + index + 1));
    return { date: key, count: counts.get(key) ?? 0 };
  });
}

export async function getStatusDistribution() {
  const apps = await entries();
  return (Object.keys(STATUS_LABEL) as ApplicationStatus[])
    .map((status) => ({
      status,
      label: STATUS_LABEL[status],
      count: count(apps, [status]),
    }))
    .filter((entry) => entry.count);
}

export async function getConversionFunnel() {
  const apps = await submitted();
  const reached = apps.map((app) => new Set([app.status, ...app.history.map((step) => step.newStatus)]));
  return STATUS_PIPELINE.map((stage) => {
    const count = reached.filter((set) => set.has(stage)).length;
    return { stage, label: STATUS_LABEL[stage], count, rate: ratio(count, apps.length) };
  });
}

export type MonthlyPoint = Awaited<ReturnType<typeof getApplicationsPerMonth>>[number];
export type DailyActivityPoint = Awaited<ReturnType<typeof getDailyActivity>>[number];
