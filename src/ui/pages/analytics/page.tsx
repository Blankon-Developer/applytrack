import {
  getApplicationsPerMonth,
  getDailyActivity,
  getMetrics,
  getPlatformPerformance,
  getStatusDistribution,
} from "@/analytics/metrics";
import { PageHeader, StatCard } from "@/ui/components/ui/primitives";
import { ApplicationsChart } from "@/ui/components/charts/applications-chart";
import { PlatformChart } from "@/ui/components/charts/platform-chart";
import { PipelineChart } from "@/ui/components/charts/pipeline-chart";
import { StatusPie } from "@/ui/components/charts/status-pie";
import { ActivityHeatmap } from "@/ui/components/charts/activity-heatmap";
import {
  TimeframeTabs,
  type TimeframeKey,
} from "@/ui/components/analytics/timeframe-tabs";
import { toPercent } from "@/ui/utils";

const RANGE_MONTHS: Record<TimeframeKey, number> = {
  "3m": 3,
  "6m": 6,
  "12m": 12,
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const sp = await searchParams;
  const rawRange = typeof sp.range === "string" ? sp.range : "6m";
  const range: TimeframeKey =
    rawRange === "3m" || rawRange === "6m" || rawRange === "12m"
      ? rawRange
      : "6m";
  const months = RANGE_MONTHS[range];

  const [metrics, monthly, platforms, distribution, dailyActivity] =
    await Promise.all([
      getMetrics(),
      getApplicationsPerMonth(months),
      getPlatformPerformance(),
      getStatusDistribution(),
      getDailyActivity(168),
    ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Application status, cadence, and platform performance."
        actions={<TimeframeTabs active={range} />}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          tone="violet"
          label="Interview rate"
          value={toPercent(metrics.interviewRate)}
          hint={`${metrics.totalInterviews} of ${metrics.totalApplications} submitted`}
        />
        <StatCard
          tone="mint"
          label="Offer rate"
          value={toPercent(metrics.offerRate)}
          hint={`${metrics.totalOffers} offer${metrics.totalOffers === 1 ? "" : "s"} received`}
        />
        <StatCard
          tone="blue"
          label="Response rate"
          value={toPercent(metrics.responseRate)}
          hint="Applications with a response"
        />
        <StatCard
          tone="slate"
          label="Rejections"
          value={metrics.totalRejections}
          hint={`${metrics.totalTechnicalTests} technical tests`}
        />
      </div>

      {/* Daily Activity Heatmap */}
      <section className="card p-5">
        <div className="mb-3">
          <h2 className="text-sm font-semibold text-[#1C1C1C] dark:text-white">
            Application activity
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Daily submission consistency across the past 24 weeks
          </p>
        </div>
        <ActivityHeatmap data={dailyActivity} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="text-sm font-semibold text-[#1C1C1C] dark:text-white">
            Current pipeline
          </h2>
          <p className="mb-4 text-xs text-slate-500 dark:text-zinc-400">
            Applications currently at each stage
          </p>
          <PipelineChart data={distribution} />
        </section>

        <section className="card p-5">
          <h2 className="text-sm font-semibold text-[#1C1C1C] dark:text-white">
            Status distribution
          </h2>
          <p className="mb-4 text-xs text-slate-500 dark:text-zinc-400">
            Current status across all tracked applications
          </p>
          <StatusPie data={distribution} />
        </section>

        <section className="card p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#1C1C1C] dark:text-white">
                Applications per month
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Last {months} months
              </p>
            </div>
          </div>
          <ApplicationsChart data={monthly} />
        </section>

        <section className="card p-5 lg:col-span-2">
          <h2 className="text-sm font-semibold text-[#1C1C1C] dark:text-white">
            Platform performance
          </h2>
          <p className="mb-4 text-xs text-slate-500 dark:text-zinc-400">
            Interview conversion rate and volume per platform
          </p>
          {platforms.length ? (
            <>
              <PlatformChart
                data={platforms.map((p) => ({
                  platform: p.platform,
                  interviewRate: Math.round(p.interviewRate * 100),
                  applications: p.applications,
                }))}
              />
              <div className="mt-5 overflow-x-auto border-t border-slate-100 pt-4 dark:border-white/10">
                <table className="w-full text-left text-sm">
                  <thead className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
                    <tr>
                      <th className="pb-2.5">Platform</th>
                      <th className="pb-2.5">Apps</th>
                      <th className="pb-2.5">Interviews</th>
                      <th className="pb-2.5">Offers</th>
                      <th className="pb-2.5">Interview rate</th>
                      <th className="pb-2.5">Offer rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {platforms.map((p) => (
                      <tr
                        key={p.platform}
                        className="text-slate-700 dark:text-zinc-300"
                      >
                        <td className="py-2.5 font-semibold text-[#1C1C1C] dark:text-white">
                          {p.platform}
                        </td>
                        <td className="py-2.5 tabular-nums">{p.applications}</td>
                        <td className="py-2.5 tabular-nums">{p.interviews}</td>
                        <td className="py-2.5 tabular-nums">{p.offers}</td>
                        <td className="py-2.5 font-semibold text-indigo-600 tabular-nums dark:text-indigo-400">
                          {toPercent(p.interviewRate)}
                        </td>
                        <td className="py-2.5 font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                          {toPercent(p.offerRate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="py-10 text-center text-sm text-slate-500 dark:text-zinc-400">
              No platform data yet.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
