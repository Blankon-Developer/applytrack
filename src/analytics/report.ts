import { buildRuleBasedInsights, type InsightReport } from "./insight-rules.ts";
import { getApplicationsPerMonth, getConversionFunnel, getMetrics, getPlatformPerformance } from "./metrics.ts";
import { request } from "../ui/data.ts";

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
