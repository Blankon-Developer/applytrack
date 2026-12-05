import Link from "@/ui/navigation";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarClock,
  ExternalLink,
  Percent,
  RefreshCw,
  Trophy,
} from "lucide-react";
import {
  getApplicationsPerMonth,
  getMetrics,
  getPlatformPerformance,
} from "@/analytics/metrics";
import { listApplications } from "@/ui/data";
import { listReminders } from "@/ui/data";
import { EmptyState, PageHeader, StatCard } from "@/ui/components/ui/primitives";
import { StatusBadge } from "@/ui/components/ui/status-badge";
import { JobFlagBadges } from "@/ui/components/ui/job-flag-badge";
import { formatAppliedDate, toPercent } from "@/ui/utils";
import { ApplicationsChart } from "@/ui/components/charts/applications-chart";
import { PlatformChart } from "@/ui/components/charts/platform-chart";

export default async function DashboardPage() {

  const [metrics, monthly, platforms, recent, reminders] = await Promise.all([
    getMetrics(),
    getApplicationsPerMonth(6),
    getPlatformPerformance(),
    listApplications({ take: 6 }),
    listReminders(),
  ]);

  const pendingReminders = reminders.filter((r) => r.status === "PENDING");
  const monthDelta = metrics.thisMonthApplications - metrics.lastMonthApplications;
  const deltaBadge =
    metrics.lastMonthApplications > 0 || metrics.thisMonthApplications > 0
      ? {
          value: `${monthDelta >= 0 ? "+" : ""}${monthDelta} vs last mo`,
          positive: monthDelta >= 0,
        }
      : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description={`${metrics.totalApplications} applications tracked · ${metrics.totalInterviews} interviews · ${pendingReminders.length} pending reminder${pendingReminders.length === 1 ? "" : "s"}`}
        actions={
          <>
            <Link href="/sync" className="btn-secondary">
              <RefreshCw className="h-4 w-4" />
              Sync Hub
            </Link>
            <Link href="/reminders" className="btn-secondary">
              <CalendarClock className="h-4 w-4" />
              Reminders
              {pendingReminders.length > 0 && (
                <span className="rounded-full bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">
                  {pendingReminders.length}
                </span>
              )}
            </Link>
            <Link href="/applications/new" className="btn-primary">
              Add Application
            </Link>
          </>
        }
      />

      {/* Snow Pastel KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          tone="blue"
          label="Total Applications"
          value={metrics.totalApplications}
          hint={`${metrics.thisMonthApplications} this month`}
          delta={deltaBadge}
          icon={<BriefcaseBusiness className="h-4 w-4" />}
        />
        <StatCard
          tone="violet"
          label="Interviews"
          value={metrics.totalInterviews}
          hint={`${toPercent(metrics.interviewRate)} interview rate`}
          icon={<Percent className="h-4 w-4" />}
        />
        <StatCard
          tone="mint"
          label="Offers"
          value={metrics.totalOffers}
          hint={`${toPercent(metrics.offerRate)} offer rate`}
          icon={<Trophy className="h-4 w-4" />}
        />
        <StatCard
          tone="slate"
          label="Active Pipeline"
          value={metrics.activeApplications}
          hint={`${metrics.totalRejections} rejected`}
          icon={<ArrowUpRight className="h-4 w-4" />}
        />
      </div>

      {/* Charts Row */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#1C1C1C] dark:text-white">
                Applications per month
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Last 6 months · Submitted vs Interviews
              </p>
            </div>
            <Link
              href="/analytics"
              className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Details →
            </Link>
          </div>
          <ApplicationsChart data={monthly} />
        </section>

        <section className="card p-5">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#1C1C1C] dark:text-white">
                Platform performance
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Interview conversion rate by job board
              </p>
            </div>
            <Link
              href="/analytics"
              className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Breakdown →
            </Link>
          </div>
          {platforms.length ? (
            <PlatformChart
              data={platforms.map((p) => ({
                platform: p.platform,
                interviewRate: Math.round(p.interviewRate * 100),
                applications: p.applications,
              }))}
            />
          ) : (
            <div className="flex h-60 items-center justify-center text-sm text-slate-400 dark:text-zinc-500">
              No platform data yet.
            </div>
          )}
        </section>
      </div>

      {/* Recent Applications */}
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/10">
          <div>
            <h2 className="text-sm font-semibold text-[#1C1C1C] dark:text-white">
              Recent applications
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Your latest submitted and captured roles
            </p>
          </div>
          <Link
            href="/applications"
            className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
          >
            View all →
          </Link>
        </div>

        {recent.items.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="No applications yet"
              description="Add your first application manually, or install the Chrome extension to capture them automatically."
              action={
                <Link href="/applications/new" className="btn-primary">
                  Add Application
                </Link>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-zinc-400">
                  <th className="px-5 py-2.5">Role &amp; Company</th>
                  <th className="px-4 py-2.5">Platform</th>
                  <th className="hidden px-4 py-2.5 sm:table-cell">Applied</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Link</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {recent.items.map((app) => (
                  <tr
                    key={app.id}
                    className="group transition hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                  >
                    <td className="px-5 py-3">
                      <Link href={`/applications/${app.id}`} className="block min-w-0">
                        <p className="truncate font-semibold text-[#1C1C1C] group-hover:text-indigo-600 dark:text-zinc-100 dark:group-hover:text-indigo-400">
                          {app.jobTitle}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                          {app.companyName}
                          {app.source === "EXTENSION" && (
                            <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                              AUTO
                            </span>
                          )}
                        </p>
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-600 dark:text-zinc-300">
                      {app.platform}
                    </td>
                    <td className="hidden px-4 py-3 text-xs text-slate-500 tabular-nums sm:table-cell dark:text-zinc-400">
                      {formatAppliedDate(app)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={app.status} />
                        <JobFlagBadges
                          jobClosed={app.jobClosed}
                          jobFlag={app.jobFlag}
                          className="hidden lg:inline-flex"
                        />
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {app.jobUrl ? (
                        <a
                          href={app.jobUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open job posting for ${app.jobTitle}`}
                          className="inline-flex rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600 dark:text-zinc-500 dark:hover:bg-white/10 dark:hover:text-indigo-400"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      ) : (
                        <span className="text-xs text-slate-300 dark:text-zinc-600">
                          —
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
