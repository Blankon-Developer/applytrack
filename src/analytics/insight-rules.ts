import type { getApplicationsPerMonth, getConversionFunnel, getMetrics, getPlatformPerformance } from "./metrics.ts";
import { toPercent } from "../ui/utils.ts";

export type InsightReport = {
  title: string;
  summary: string;
  insights: string[];
  recommendations: string[];
  generatedBy: "rules";
};

export type Snapshot = {
  metrics: Awaited<ReturnType<typeof getMetrics>>;
  platforms: Awaited<ReturnType<typeof getPlatformPerformance>>;
  monthly: Awaited<ReturnType<typeof getApplicationsPerMonth>>;
  funnel: Awaited<ReturnType<typeof getConversionFunnel>>;
};

/** Where each rule writes what it found. */
type Findings = { insights: string[]; recommendations: string[] };

/** This month against last month. */
function volumeTrend({ metrics }: Snapshot, { insights }: Findings) {
  const trend = metrics.thisMonthApplications - metrics.lastMonthApplications;
  insights.push(
    trend >= 0
      ? `You applied to ${metrics.thisMonthApplications} jobs this month, ${trend} more than last month.`
      : `You applied to ${metrics.thisMonthApplications} jobs this month, ${Math.abs(trend)} fewer than last month.`,
  );
}

/** Interview and offer rates against rough industry ballparks. */
function rateBenchmarks({ metrics }: Snapshot, { insights, recommendations }: Findings) {
  if (metrics.totalApplications > 0) {
    if (metrics.interviewRate < 0.1) {
      insights.push(`Interview rate is ${toPercent(metrics.interviewRate)} — below the ~10-20% typical range.`);
      recommendations.push(
        "Tailor your CV and cover letter to each job description; generic applications rarely pass screening.",
      );
    } else {
      insights.push(`Interview rate is ${toPercent(metrics.interviewRate)} — solid for an active search.`);
    }
    if (metrics.offerRate > 0) {
      insights.push(`Offer rate is ${toPercent(metrics.offerRate)} across ${metrics.totalApplications} applications.`);
    }
  }
}

/** Which board converts best, and which one to spend less time on. */
function platformComparison({ platforms }: Snapshot, { insights, recommendations }: Findings) {
  if (platforms.length > 1) {
    const best = [...platforms].sort((a, b) => b.interviewRate - a.interviewRate || b.applications - a.applications)[0];
    if (best.interviewRate > 0) {
      insights.push(
        `${best.platform} converts best: ${toPercent(best.interviewRate)} interview rate over ${best.applications} applications.`,
      );
      recommendations.push(`Prioritize ${best.platform} for future applications.`);
    }
    const worst = platforms.filter((p) => p.applications >= 3).sort((a, b) => a.interviewRate - b.interviewRate)[0];
    if (worst && worst.platform !== best.platform && worst.interviewRate < best.interviewRate) {
      recommendations.push(
        `Reduce time on ${worst.platform} (${toPercent(worst.interviewRate)} interview rate) until your CV is optimized for it.`,
      );
    }
  }
}

/** The first stage where most applications stop. */
function funnelDropOff({ funnel }: Snapshot, { insights, recommendations }: Findings) {
  for (let i = 1; i < funnel.length; i++) {
    const prev = funnel[i - 1];
    const cur = funnel[i];
    if (prev.count >= 3) {
      const drop = prev.count ? 1 - cur.count / prev.count : 0;
      if (drop >= 0.6) {
        insights.push(`Biggest drop-off: ${prev.label} → ${cur.label} (${toPercent(drop)} of applications stop here).`);
        recommendations.push(
          cur.stage === "HR_SCREENING"
            ? "Improve your resume keywords so it passes recruiter/ATS screening."
            : cur.stage === "INTERVIEW"
              ? "Practice common interview questions and prepare STAR stories about your projects."
              : `Focus on preparing for the ${cur.label} stage.`,
        );
        break;
      }
    }
  }
}

/** Applying in one burst instead of steadily. */
function consistency({ metrics, monthly }: Snapshot, { recommendations }: Findings) {
  const activeMonths = monthly.filter((m) => m.applications > 0).length;
  if (metrics.totalApplications > 0 && activeMonths <= 1) {
    recommendations.push("Apply consistently (3-5 quality applications per week) instead of batching.");
  }
}

export function buildRuleBasedInsights(s: Snapshot): InsightReport {
  const findings: Findings = { insights: [], recommendations: [] };
  for (const rule of [volumeTrend, rateBenchmarks, platformComparison, funnelDropOff, consistency]) rule(s, findings);
  const { insights, recommendations } = findings;
  const { metrics } = s;

  if (!insights.length) insights.push("Not enough data yet — add more applications to unlock insights.");

  return {
    title: `Job Search Report — ${new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" })}`,
    summary: `You have ${metrics.totalApplications} total applications, ${metrics.totalInterviews} interviews, ${metrics.totalOffers} offers and ${metrics.totalRejections} rejections. ${metrics.activeApplications} applications are still in progress.`,
    insights,
    recommendations: recommendations.slice(0, 4),
    generatedBy: "rules",
  };
}
