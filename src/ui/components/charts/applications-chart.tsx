import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MonthlyPoint } from "@/analytics/metrics";
import { useTheme } from "@/ui/components/theme/theme-provider";

export function ApplicationsChart({ data }: { data: MonthlyPoint[] }) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const gridColor = isDark ? "rgba(255,255,255,0.06)" : "#EEF2F6";
  const tickColor = isDark ? "#71717A" : "#94A3B8";
  const trackFill = isDark ? "rgba(255,255,255,0.05)" : "#F1F5F9";
  const tooltipStyle = {
    borderRadius: 12,
    border: isDark ? "1px solid rgba(255,255,255,0.1)" : "1px solid #E2E8F0",
    backgroundColor: isDark ? "#1C1E24" : "#FFFFFF",
    color: isDark ? "#F4F4F5" : "#1C1C1C",
    fontSize: 12,
    boxShadow: "0 8px 24px -8px rgba(15, 23, 42, 0.18)",
  };

  return (
    <div className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barGap={6} barCategoryGap="24%">
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tick={{ fill: tickColor, fontSize: 11 }}
          />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={{ fill: tickColor, fontSize: 11 }}
            width={28}
          />
          <Tooltip
            cursor={{ fill: isDark ? "rgba(255,255,255,0.03)" : "rgba(15,23,42,0.03)" }}
            contentStyle={tooltipStyle}
          />
          <Legend
            iconType="circle"
            iconSize={8}
            wrapperStyle={{ fontSize: 12, color: tickColor }}
          />
          <Bar
            dataKey="applications"
            name="Applications"
            fill={isDark ? "#60A5FA" : "#3B82F6"}
            background={{ fill: trackFill, radius: 999 }}
            radius={[999, 999, 999, 999]}
            maxBarSize={16}
          />
          <Bar
            dataKey="interviews"
            name="Interviews"
            fill={isDark ? "#A78BFA" : "#6366F1"}
            background={{ fill: trackFill, radius: 999 }}
            radius={[999, 999, 999, 999]}
            maxBarSize={16}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
