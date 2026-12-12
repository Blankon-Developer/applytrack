import { progressPercent, type ApplicationStatus } from "@/applications/status";
import { cn } from "@/ui/utils";

const SEGMENTS = 4;

function barColor(status: ApplicationStatus) {
  if (status === "REJECTED") return "bg-rose-400";
  if (status === "ACCEPTED" || status === "OFFER") return "bg-emerald-500";
  if (status === "WITHDRAWN") return "bg-amber-400";
  return "bg-indigo-500";
}

/** Four-segment bar showing how far an application has moved through the pipeline. */
export function StageProgressBar({ status }: { status: ApplicationStatus }) {
  const pct = progressPercent(status);
  // Always fill at least one segment so a fresh application still shows progress.
  const filled = Math.max(1, Math.round((pct / 100) * SEGMENTS));
  const color = barColor(status);

  return (
    <div className="flex items-center gap-2" title={`${pct}% pipeline progress`}>
      <div className="flex w-20 gap-1">
        {Array.from({ length: SEGMENTS }).map((_, i) => (
          <span
            key={i}
            className={cn("h-1.5 flex-1 rounded-full", i < filled ? color : "bg-slate-200 dark:bg-white/10")}
          />
        ))}
      </div>
      <span className="text-[11px] font-medium text-slate-400 tabular-nums dark:text-zinc-500">{pct}%</span>
    </div>
  );
}
