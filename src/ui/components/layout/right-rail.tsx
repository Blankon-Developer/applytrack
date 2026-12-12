import Link from "@/ui/navigation";
import type { ReactNode } from "react";
import { CalendarClock, X } from "lucide-react";
import { STATUS_LABEL, type ApplicationStatus } from "@/applications/status";
import { cn, formatDate } from "@/ui/utils";

export type RailReminder = {
  id: string;
  dueAt: string;
  status: string;
  application: {
    id: string;
    jobTitle: string;
    companyName: string;
    platform: string;
  };
};

export type RailActivity = {
  id: string;
  jobTitle: string;
  companyName: string;
  platform: string;
  status: ApplicationStatus;
  lastStatusChangeAt: Date;
};

const DOT_COLOR: Partial<Record<ApplicationStatus, string>> = {
  CLICKED_APPLY: "bg-amber-400",
  APPLIED: "bg-slate-400",
  HR_SCREENING: "bg-sky-400",
  INTERVIEW: "bg-indigo-500",
  TECHNICAL_TEST: "bg-violet-500",
  USER_INTERVIEW: "bg-fuchsia-500",
  OFFER: "bg-emerald-500",
  ACCEPTED: "bg-green-500",
  REJECTED: "bg-rose-500",
  WITHDRAWN: "bg-amber-500",
  NO_INFO: "bg-zinc-500",
};

function RailSection({
  title,
  href,
  linkLabel,
  empty,
  onNavigate,
  children,
}: {
  title: string;
  href: string;
  linkLabel: string;
  /** Shown instead of the list when there is nothing to list. */
  empty: string | null;
  onNavigate?: () => void;
  children: ReactNode;
}) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-semibold text-[#1C1C1C] dark:text-white">{title}</h2>
        <Link
          href={href}
          onClick={onNavigate}
          className="text-[11px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
        >
          {linkLabel}
        </Link>
      </div>
      {empty ? (
        <p className="rounded-xl bg-slate-50 px-3 py-3 text-xs text-slate-500 dark:bg-white/5 dark:text-zinc-400">
          {empty}
        </p>
      ) : (
        <ul className="space-y-2">{children}</ul>
      )}
    </div>
  );
}

function RailItem({
  href,
  onNavigate,
  marker,
  title,
  detail,
}: {
  href: string;
  onNavigate?: () => void;
  marker: ReactNode;
  title: string;
  detail: ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        onClick={onNavigate}
        className="flex items-start gap-2.5 rounded-xl p-2 transition hover:bg-slate-50 dark:hover:bg-white/5"
      >
        {marker}
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-[#1C1C1C] dark:text-zinc-100">{title}</p>
          <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">{detail}</p>
        </div>
      </Link>
    </li>
  );
}

/** Pending follow-ups and recently changed applications, shown beside the page. */
export function RightRailBody({
  reminders,
  activities,
  onNavigate,
}: {
  reminders: RailReminder[];
  activities: RailActivity[];
  onNavigate?: () => void;
}) {
  return (
    <div className="space-y-6">
      <RailSection
        title="Reminders"
        href="/reminders"
        linkLabel="View all"
        empty={reminders.length === 0 ? "No pending follow-ups. You're all caught up." : null}
        onNavigate={onNavigate}
      >
        {reminders.slice(0, 4).map((r) => (
          <RailItem
            key={r.id}
            href={`/applications/${r.application.id}`}
            onNavigate={onNavigate}
            marker={
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300">
                <CalendarClock className="h-3.5 w-3.5" />
              </span>
            }
            title={r.application.jobTitle}
            detail={`${r.application.companyName} · Due ${formatDate(r.dueAt)}`}
          />
        ))}
      </RailSection>

      <RailSection
        title="Recent Activities"
        href="/applications"
        linkLabel="All jobs"
        empty={activities.length === 0 ? "No recent activity yet." : null}
        onNavigate={onNavigate}
      >
        {activities.slice(0, 5).map((a) => (
          <RailItem
            key={a.id}
            href={`/applications/${a.id}`}
            onNavigate={onNavigate}
            marker={
              <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", DOT_COLOR[a.status] ?? "bg-slate-400")} />
            }
            title={a.jobTitle}
            detail={`${STATUS_LABEL[a.status]} · ${a.companyName}`}
          />
        ))}
      </RailSection>
    </div>
  );
}

/** Below the xl breakpoint the rail opens as a slide-over dialog instead of a column. */
export function RightRailSlideOver({
  reminders,
  activities,
  onClose,
}: {
  reminders: RailReminder[];
  activities: RailActivity[];
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end xl:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Reminders and recent activity"
    >
      <div className="fixed inset-0 bg-black/40 backdrop-blur-[1px]" onClick={onClose} />
      <aside className="relative z-10 h-full w-80 max-w-[85vw] overflow-y-auto border-l border-slate-200 bg-white px-4 py-5 shadow-xl dark:border-white/10 dark:bg-[#111216]">
        <div className="mb-4 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
            Activity Feed
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-zinc-400 dark:hover:bg-white/5"
            aria-label="Close activity panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <RightRailBody reminders={reminders} activities={activities} onNavigate={onClose} />
      </aside>
    </div>
  );
}
