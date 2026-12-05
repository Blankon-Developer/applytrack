import type { DailyActivityPoint } from "@/analytics/metrics";
import { cn } from "@/ui/utils";

function intensityClass(count: number, maxCount: number): string {
  if (count <= 0) {
    return "bg-slate-100 dark:bg-white/[0.06]";
  }
  const ratio = maxCount > 1 ? count / maxCount : 1;
  if (ratio <= 0.25) {
    return "bg-indigo-200 dark:bg-cyan-900/70";
  }
  if (ratio <= 0.5) {
    return "bg-indigo-400 dark:bg-cyan-700";
  }
  if (ratio <= 0.75) {
    return "bg-indigo-500 dark:bg-cyan-500";
  }
  return "bg-indigo-700 dark:bg-cyan-300";
}

function formatShortDate(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function ActivityHeatmap({ data }: { data: DailyActivityPoint[] }) {
  if (!data.length) return null;

  // Pad leading days so each column starts on Sunday (0) .. Saturday (6)
  const [y0, m0, d0] = data[0].date.split("-").map(Number);
  const firstDay = new Date(y0, (m0 || 1) - 1, d0 || 1).getDay();

  type Cell = DailyActivityPoint | null;
  const cells: Cell[] = [
    ...Array.from({ length: firstDay }, () => null),
    ...data,
  ];
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const weeks: Cell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  const maxCount = Math.max(1, ...data.map((d) => d.count));
  const totalInPeriod = data.reduce((sum, d) => sum + d.count, 0);
  const activeDays = data.filter((d) => d.count > 0).length;

  // Month label per week column (show when month changes)
  const monthLabels = weeks.map((week, idx) => {
    const firstValid = week.find((c) => c !== null);
    if (!firstValid) return "";
    const [, m, d] = firstValid.date.split("-").map(Number);
    const dt = new Date(Number(firstValid.date.slice(0, 4)), m - 1, d);
    const prevWeek = idx > 0 ? weeks[idx - 1].find((c) => c !== null) : null;
    const prevMonth = prevWeek ? Number(prevWeek.date.slice(5, 7)) : -1;
    if (idx === 0 || m !== prevMonth) {
      return dt.toLocaleDateString("en-GB", { month: "short" });
    }
    return "";
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
        <span>
          <strong className="font-semibold text-[#1C1C1C] dark:text-white">
            {totalInPeriod}
          </strong>{" "}
          applications across{" "}
          <strong className="font-semibold text-[#1C1C1C] dark:text-white">
            {activeDays}
          </strong>{" "}
          active days in the last 24 weeks
        </span>
        <div className="flex items-center gap-1.5 text-[11px]">
          <span>Less</span>
          <span className="h-2.5 w-2.5 rounded-[3px] bg-slate-100 dark:bg-white/[0.06]" />
          <span className="h-2.5 w-2.5 rounded-[3px] bg-indigo-200 dark:bg-cyan-900/70" />
          <span className="h-2.5 w-2.5 rounded-[3px] bg-indigo-400 dark:bg-cyan-700" />
          <span className="h-2.5 w-2.5 rounded-[3px] bg-indigo-500 dark:bg-cyan-500" />
          <span className="h-2.5 w-2.5 rounded-[3px] bg-indigo-700 dark:bg-cyan-300" />
          <span>More</span>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-block min-w-full">
          {/* Month headers */}
          <div className="mb-1.5 flex gap-1.5 pl-7">
            {weeks.map((_, idx) => (
              <div
                key={idx}
                className="w-3.5 shrink-0 text-[10px] font-medium text-slate-400 dark:text-zinc-500"
              >
                {monthLabels[idx]}
              </div>
            ))}
          </div>

          <div className="flex gap-1.5">
            {/* Weekday labels */}
            <div className="flex w-6 shrink-0 flex-col justify-between py-0.5 text-[10px] text-slate-400 dark:text-zinc-500">
              <span className="h-3.5 leading-[14px]"></span>
              <span className="h-3.5 leading-[14px]">Mon</span>
              <span className="h-3.5 leading-[14px]"></span>
              <span className="h-3.5 leading-[14px]">Wed</span>
              <span className="h-3.5 leading-[14px]"></span>
              <span className="h-3.5 leading-[14px]">Fri</span>
              <span className="h-3.5 leading-[14px]"></span>
            </div>

            {weeks.map((week, wIdx) => (
              <div key={wIdx} className="flex flex-col gap-1.5">
                {week.map((cell, dIdx) =>
                  cell ? (
                    <div
                      key={cell.date}
                      title={`${formatShortDate(cell.date)}: ${cell.count} application${cell.count === 1 ? "" : "s"}`}
                      className={cn(
                        "h-3.5 w-3.5 rounded-[4px] transition-transform hover:scale-110",
                        intensityClass(cell.count, maxCount),
                      )}
                    />
                  ) : (
                    <div key={`empty-${wIdx}-${dIdx}`} className="h-3.5 w-3.5" />
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
