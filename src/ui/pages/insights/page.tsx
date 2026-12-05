import { getLatestReport } from "@/ui/data";
import { PageHeader } from "@/ui/components/ui/primitives";
import { InsightPanel } from "@/ui/components/insights/insight-panel";

export default async function InsightsPage() {
  const report = await getLatestReport();

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Insights"
        description="Your search, summarized — what happened, and what to do next."
      />
      <InsightPanel
        initialReport={report ? JSON.parse(JSON.stringify(report)) : null}
      />
    </div>
  );
}
