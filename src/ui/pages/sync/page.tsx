import { SyncAccess } from "@/ui/components/layout/sync-access";
import { CheckCircle2, RefreshCw } from "lucide-react";
import { PageHeader } from "@/ui/components/ui/primitives";
import { getPlatformSyncOverview } from "@/ui/data";
import { formatDate } from "@/ui/utils";

type PlatformGuide = {
  name: string;
  badge: string;
  capabilities: string[];
  summary: string;
  steps: string[];
  note?: string;
};

const PLATFORM_GUIDES: PlatformGuide[] = [
  {
    name: "Glints",
    badge: "One-Click Sync + Auto Capture",
    capabilities: ["Full status timeline", "Scam & closed-posting signals", "In-browser fetch"],
    summary:
      "Pulls your complete application history, timeline updates, and job-posting flags directly inside your browser session.",
    steps: [
      "Sign in to glints.com in your browser.",
      "Open the ApplyTrack extension popup while on any Glints tab.",
      "Click Sync Glints to import and refresh all applications.",
    ],
  },
  {
    name: "JobStreet",
    badge: "One-Click Sync + Auto Capture",
    capabilities: ["Native apply confirmation", "Status timeline sync", "Company-site fallback"],
    summary:
      "Automatically records native JobStreet Indonesia submissions and reads your Applied Jobs history from My Activity.",
    steps: [
      "Sign in to id.jobstreet.com and unlock ApplyTrack.",
      "With a JobStreet tab active, press Sync JobStreet in the extension popup.",
      "It refreshes My Activity → Applied Jobs and syncs verified submissions.",
    ],
    note: "Applied on an external company website? Return to the JobStreet job listing and click Capture this job → Mark as applied.",
  },
  {
    name: "LinkedIn",
    badge: "Tracker Sync + Easy Apply",
    capabilities: ["Easy Apply confirmation", "Clicked Apply tracking", "Job Tracker import"],
    summary:
      "Captures Easy Apply upon submission confirmation, tracks external Apply clicks as Clicked Apply, and syncs your Job Tracker.",
    steps: [
      "Open linkedin.com/jobs-tracker/ (Applied or Clicked Apply tab).",
      "Open the ApplyTrack popup and click Sync LinkedIn.",
      "Confirming Yes on external application prompts also refreshes Applied jobs.",
    ],
  },
  {
    name: "Indeed",
    badge: "Real-Time Status + Smart Apply",
    capabilities: ["Smart Apply auto-capture", "Live My Jobs status mirror", "Explicit reset support"],
    summary:
      "Captures Indeed Smart Apply submissions and mirrors status updates made in My jobs → Update status.",
    steps: [
      "Keep Auto-Capture enabled in the extension for Smart Apply & live status mirroring.",
      "To recover missed changes, open myjobs.indeed.com/applied and click Sync Indeed.",
    ],
  },
  {
    name: "Kalibrr",
    badge: "Extension Sync",
    capabilities: ["Completed applications", "Application status", "Closed jobs"],
    summary:
      "Imports completed applications from your signed-in Kalibrr session.",
    steps: [
      "Open any page in your signed-in Kalibrr job seeker tab.",
      "Open the ApplyTrack extension and click Sync Kalibrr.",
    ],
  },
];

export default async function SyncPage() {
  const stats = await getPlatformSyncOverview();
  const byPlatform = new Map(stats.map((s) => [s.platform, s]));
  const totalTracked = stats.reduce((sum, s) => sum + s.count, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sync Hub"
        description={`${totalTracked} application${totalTracked === 1 ? "" : "s"} synced across your connected job boards.`}
      />

      <SyncAccess />

      {/* Platform Cards Grid */}
      <div className="grid gap-4 md:grid-cols-2">
        {PLATFORM_GUIDES.map((guide) => {
          const stat = byPlatform.get(guide.name);
          const count = stat?.count ?? 0;
          return (
            <section key={guide.name} className="card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-[#1C1C1C] dark:text-white">
                        {guide.name}
                      </h3>
                      <span className="badge bg-slate-100 text-slate-700 ring-slate-200/80 dark:bg-white/10 dark:text-zinc-300 dark:ring-white/10">
                        {guide.badge}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                      {guide.summary}
                    </p>
                  </div>
                  <div className="shrink-0 rounded-xl bg-slate-50 px-3 py-1.5 text-right dark:bg-white/[0.04]">
                    <p className="text-lg font-bold leading-none text-[#1C1C1C] tabular-nums dark:text-white">
                      {count}
                    </p>
                    <p className="mt-0.5 text-[10px] font-medium text-slate-400 dark:text-zinc-500">
                      tracked
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {guide.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-50/80 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {cap}
                    </span>
                  ))}
                </div>

                <ol className="mt-4 space-y-1.5 border-t border-slate-100 pt-3.5 text-xs text-slate-600 dark:border-white/10 dark:text-zinc-300">
                  {guide.steps.map((step, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-600 dark:bg-white/10 dark:text-zinc-300">
                        {i + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>

                {guide.note && (
                  <p className="mt-3 rounded-xl bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                    {guide.note}
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-400 dark:border-white/10 dark:text-zinc-500">
                <span className="inline-flex items-center gap-1">
                  <RefreshCw className="h-3 w-3" />
                  {stat?.lastUpdatedAt
                    ? `Last activity ${formatDate(stat.lastUpdatedAt)}`
                    : "No synced jobs yet"}
                </span>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
