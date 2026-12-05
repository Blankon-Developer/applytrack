import { generateReport } from "@/analytics/report";
import type { InsightReport } from "@/analytics/insight-rules";
import { useState } from "react";
import { FileText, Lightbulb, RefreshCw, Target } from "lucide-react";
import { useToast } from "@/ui/components/ui/toaster";
import { cn } from "@/ui/utils";

type Report = InsightReport & { createdAt?: string };

export function InsightPanel({
  initialReport,
}: {
  initialReport: Report | null;
}) {
  const { toast } = useToast();
  const [report, setReport] = useState<Report | null>(initialReport);
  const [loading, setLoading] = useState(false);

  async function generate() {
    setLoading(true);
    try {
      setReport(await generateReport());
      toast("New report generated");
    } catch {
      toast("Failed to generate report", "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-indigo-200/70 bg-[#EEF2FF] p-4 text-xs text-slate-700 sm:flex-row sm:items-center sm:justify-between dark:border-indigo-500/25 dark:bg-indigo-500/10 dark:text-zinc-300">
        <p>
          Reports are built from your own application data — statuses,
          timelines, and platforms — so you can see what to do next.
        </p>
        <button
          className="btn-primary shrink-0 !px-3.5 !py-2 !text-xs"
          onClick={generate}
          disabled={loading}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          {loading ? "Analyzing…" : "Generate report"}
        </button>
      </div>

      {!report ? (
        <div className="card flex flex-col items-center px-6 py-16 text-center">
          <Lightbulb className="h-8 w-8 text-indigo-400" />
          <h3 className="mt-3 text-sm font-semibold text-[#1C1C1C] dark:text-white">
            No report yet
          </h3>
          <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-zinc-400">
            Generate your first report to see personalized insights and
            recommendations.
          </p>
          <button
            className="btn-primary mt-4"
            onClick={generate}
            disabled={loading}
          >
            {loading ? "Analyzing…" : "Generate report"}
          </button>
        </div>
      ) : (
        <>
          <div className="card p-5 sm:p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                <FileText className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-bold text-[#1C1C1C] dark:text-white">
                  {report.title}
                </h2>
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-zinc-500">
                  Quick Report
                  {report.createdAt &&
                    ` · ${new Date(report.createdAt).toLocaleString("en-GB")}`}
                </p>
              </div>
            </div>
            <p className="mt-4 rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-sm leading-relaxed text-slate-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-300">
              {report.summary}
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#1C1C1C] dark:text-white">
                <Lightbulb className="h-4 w-4 text-amber-500" /> Insights
              </h2>
              <ul className="space-y-2.5">
                {report.insights.map((item, i) => (
                  <li
                    key={i}
                    className="flex gap-2.5 text-sm text-slate-700 dark:text-zinc-300"
                  >
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                    {item}
                  </li>
                ))}
              </ul>
            </section>

            <section className="card p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#1C1C1C] dark:text-white">
                <Target className="h-4 w-4 text-emerald-500" /> Recommendations
              </h2>
              {report.recommendations.length ? (
                <ol className="space-y-2.5">
                  {report.recommendations.map((item, i) => (
                    <li
                      key={i}
                      className="flex gap-2.5 text-sm text-slate-700 dark:text-zinc-300"
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        {i + 1}
                      </span>
                      {item}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-slate-500 dark:text-zinc-400">
                  No recommendations yet.
                </p>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
