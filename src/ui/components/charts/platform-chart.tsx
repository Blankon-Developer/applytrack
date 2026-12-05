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
import { useTheme } from "@/ui/components/theme/theme-provider";

const LIGHT_COLORS = ["#3B82F6", "#6366F1", "#8B5CF6", "#0EA5E9", "#10B981", "#F59E0B"];
const DARK_COLORS = ["#60A5FA", "#818CF8", "#A78BFA", "#22D3EE", "#34D399", "#FBBF24"];

export function PlatformChart({
  data,
}: {
  data: { platform: string; interviewRate: number; applications: number }[];
}) {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const palette = isDark ? DARK_COLORS : LIGHT_COLORS;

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
    <div className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 4, right: 18 }}>
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={gridColor} />
          <XAxis
            type="number"
            domain={[0, 100]}
            unit="%"
            tickLine={false}
            axisLine={false}
            tick={{ fill: tickColor, fontSize: 11 }}
          />
          <YAxis
            type="category"
            dataKey="platform"
            tickLine={false}
            axisLine={false}
            tick={{ fill: tickColor, fontSize: 12 }}
            width={82}
          />
          <Tooltip
            cursor={{ fill: isDark ? "rgba(255,255,255,0.03)" : "rgba(15,23,42,0.03)" }}
            formatter={(value, _name, item) => [
              `${value}% (${item?.payload?.applications ?? 0} apps)`,
              "Interview rate",
            ]}
            contentStyle={tooltipStyle}
          />
          <Bar
            dataKey="interviewRate"
            background={{ fill: trackFill, radius: 999 }}
            radius={[999, 999, 999, 999]}
            barSize={14}
          >
            {data.map((entry, i) => (
              <Cell key={entry.platform} fill={palette[i % palette.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
