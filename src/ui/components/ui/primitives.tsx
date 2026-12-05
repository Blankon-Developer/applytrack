import { cn } from "@/ui/utils";

export type StatTone = "blue" | "slate" | "mint" | "violet" | "neutral";

const TONE_CLASS: Record<StatTone, string> = {
  blue: "bg-[#E3F5FF] border-sky-200/60 dark:bg-sky-500/10 dark:border-sky-500/20",
  slate: "bg-[#E5ECF6] border-slate-200/70 dark:bg-slate-500/10 dark:border-slate-500/20",
  mint: "bg-[#E8F8F0] border-emerald-200/60 dark:bg-emerald-500/10 dark:border-emerald-500/20",
  violet: "bg-[#EEF2FF] border-indigo-200/60 dark:bg-indigo-500/10 dark:border-indigo-500/20",
  neutral: "card",
};

const ICON_TONE_CLASS: Record<StatTone, string> = {
  blue: "bg-white/70 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
  slate: "bg-white/70 text-slate-700 dark:bg-slate-500/20 dark:text-slate-300",
  mint: "bg-white/70 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
  violet: "bg-white/70 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300",
  neutral: "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-zinc-300",
};

export function StatCard({
  label,
  value,
  hint,
  accent = "text-[#1C1C1C] dark:text-white",
  icon,
  tone = "neutral",
  delta,
}: {
  label: string;
  value: string | number;
  hint?: string;
  accent?: string;
  icon?: React.ReactNode;
  tone?: StatTone;
  delta?: { value: string; positive?: boolean };
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border p-5 transition duration-150 hover:-translate-y-0.5",
        TONE_CLASS[tone],
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-600 dark:text-zinc-400">
          {label}
        </p>
        {icon && (
          <span
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl",
              ICON_TONE_CLASS[tone],
            )}
          >
            {icon}
          </span>
        )}
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2">
        <p
          className={cn(
            "text-[1.85rem] leading-none font-bold tracking-tight tabular-nums",
            accent,
          )}
        >
          {value}
        </p>
        {delta && (
          <span
            className={cn(
              "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
              delta.positive
                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                : "bg-rose-500/15 text-rose-700 dark:text-rose-300",
            )}
          >
            {delta.value}
          </span>
        )}
      </div>

      {hint && (
        <p className="mt-2 text-xs text-slate-600/90 dark:text-zinc-400">{hint}</p>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-14 text-center dark:border-white/15 dark:bg-[#16171C]">
      {icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-zinc-400">
          {icon}
        </div>
      )}
      <h3 className="text-sm font-semibold text-[#1C1C1C] dark:text-white">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-zinc-400">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl leading-tight font-bold tracking-tight text-[#1C1C1C] dark:text-white">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
