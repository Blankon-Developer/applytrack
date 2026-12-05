import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { STATUS_LABEL, STATUS_PIPELINE, statusChartColor, type ApplicationStatus } from "@/applications/status";
import { useTheme } from "@/ui/components/theme/theme-provider";

export function PipelineChart({ data }: { data: { status: ApplicationStatus; count: number }[] }) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const counts = new Map(data.map(({ status, count }) => [status, count]));
  const chartData = [...STATUS_PIPELINE, "NO_INFO" as const].map((stage) => ({
    stage,
    label: STATUS_LABEL[stage],
    count: counts.get(stage) ?? 0,
  }));

  const gridColor = isDark ? "rgba(255,255,255,0.06)" : "#EEF2F6";
  const tickColor = isDark ? "#A1A1AA" : "#64748B";
  const trackFill = isDark ? "rgba(255,255,255,0.06)" : "#F1F5F9";
  const tooltipStyle = {
    borderRadius: 12,
    border: isDark ? "1px solid rgba(255,255,255,0.1)" : "1px solid #E2E8F0",
    backgroundColor: isDark ? "#1C1E24" : "#FFFFFF",
    color: isDark ? "#F4F4F5" : "#1C1C1C",
    fontSize: 12,
  };

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} layout="vertical" margin={{ left: 4, right: 20 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridColor} />
          <XAxis
            type="number"
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={{ fill: tickColor, fontSize: 11 }}
          />
          <YAxis
            type="category"
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fill: tickColor, fontSize: 12 }}
            width={108}
          />
          <Tooltip
            cursor={{ fill: isDark ? "rgba(255,255,255,0.03)" : "rgba(15,23,42,0.03)" }}
            formatter={(value) => [`${value}`, "Applications"]}
            contentStyle={tooltipStyle}
          />
          <Bar
            dataKey="count"
            background={{ fill: trackFill, radius: 999 }}
            radius={[999, 999, 999, 999]}
            barSize={16}
          >
            {chartData.map((d, i) => (
              <Cell key={d.stage} fill={statusChartColor(d.stage, i)} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
