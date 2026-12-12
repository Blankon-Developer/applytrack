import { buildRuleBasedInsights, type InsightReport } from "./insight-rules";
import { getApplicationsPerMonth, getConversionFunnel, getMetrics, getPlatformPerformance } from "./metrics";
import { request } from "@/ui/data";

export async function generateReport() {
  const [metrics, platforms, monthly, funnel] = await Promise.all([
    getMetrics(),
    getPlatformPerformance(),
    getApplicationsPerMonth(6),
    getConversionFunnel(),
  ]);
  const result = buildRuleBasedInsights({ metrics, platforms, monthly, funnel });
  return request<InsightReport & { createdAt: string }>("save-report", {
    ...result,
    createdAt: new Date().toISOString(),
  });
}
