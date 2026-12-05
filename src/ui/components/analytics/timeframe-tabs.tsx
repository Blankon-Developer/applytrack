import Link from "@/ui/navigation";
import { cn } from "@/ui/utils";

const RANGES = [
  { key: "3m", label: "3M" },
  { key: "6m", label: "6M" },
  { key: "12m", label: "12M" },
] as const;

export type TimeframeKey = (typeof RANGES)[number]["key"];

export function TimeframeTabs({ active }: { active: TimeframeKey }) {
  return (
    <div
      className="inline-flex items-center rounded-xl border border-slate-200/80 bg-white p-1 dark:border-white/10 dark:bg-[#16171C]"
      role="tablist"
      aria-label="Analytics timeframe"
    >
      {RANGES.map((item) => {
        const isActive = item.key === active;
        return (
          <Link
            key={item.key}
            href={`/analytics?range=${item.key}`}
            role="tab"
            aria-selected={isActive}
            className={cn(
              "rounded-lg px-3 py-1 text-xs font-semibold transition",
              isActive
                ? "bg-[#1C1C1C] text-white dark:bg-indigo-500 dark:text-white"
                : "text-slate-500 hover:text-[#1C1C1C] dark:text-zinc-400 dark:hover:text-zinc-100",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
