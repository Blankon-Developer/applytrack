import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { statusChartColor } from "@/applications/status";
import { useTheme } from "@/ui/components/theme/theme-provider";

export function StatusPie({
  data,
}: {
  data: { status: string; label: string; count: number }[];
}) {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const total = data.reduce((sum, item) => sum + item.count, 0);

  const tooltipStyle = {
    borderRadius: 12,
    border: isDark ? "1px solid rgba(255,255,255,0.1)" : "1px solid #E2E8F0",
    backgroundColor: isDark ? "#1C1E24" : "#FFFFFF",
    color: isDark ? "#F4F4F5" : "#1C1C1C",
    fontSize: 12,
  };

  if (!data.length || total === 0) {
    return (
      <div className="flex h-72 items-center justify-center text-sm text-slate-400 dark:text-zinc-500">
        No application data yet.
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="count"
              nameKey="label"
              innerRadius="64%"
              outerRadius="88%"
              paddingAngle={3}
              cornerRadius={6}
              strokeWidth={0}
            >
              {data.map((d, i) => (
                <Cell key={d.status} fill={statusChartColor(d.status, i)} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value, name) => [
                `${value} (${Math.round((Number(value) / total) * 100)}%)`,
                String(name),
              ]}
              contentStyle={tooltipStyle}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold tracking-tight text-[#1C1C1C] tabular-nums dark:text-white">
            {total}
          </span>
          <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500">
            Total apps
          </span>
        </div>
      </div>

      <div className="grid w-full grid-cols-2 gap-x-4 gap-y-2 text-xs">
        {data.map((d, i) => {
          const share = Math.round((d.count / total) * 100);
          return (
            <div
              key={d.status}
              className="flex items-center justify-between gap-2 rounded-lg px-2 py-1"
            >
              <span className="flex min-w-0 items-center gap-2 text-slate-600 dark:text-zinc-300">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: statusChartColor(d.status, i) }}
                />
                <span className="truncate">{d.label}</span>
              </span>
              <span className="shrink-0 font-semibold text-[#1C1C1C] tabular-nums dark:text-zinc-100">
                {d.count}
                <span className="ml-1 font-normal text-slate-400 dark:text-zinc-500">
                  ({share}%)
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
