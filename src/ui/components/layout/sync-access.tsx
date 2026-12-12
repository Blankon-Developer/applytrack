import { Puzzle, Sparkles } from "lucide-react";

import Link from "@/ui/navigation";

export function SyncAccess() {
  return (
    <section className="rounded-2xl border border-indigo-200/70 bg-[#EEF2FF] p-5 dark:border-indigo-500/25 dark:bg-indigo-500/10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-indigo-600 shadow-sm dark:bg-black/30 dark:text-indigo-300">
            <Puzzle className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-[#1C1C1C] dark:text-white">Browser-first sync with ApplyTrack</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
              Sign in to a supported job board, then open the extension popup and click <strong>Sync</strong>. Your
              applications are stored in this Chrome profile.
            </p>
            <Link
              className="mt-3 inline-block text-xs font-semibold text-indigo-700 underline dark:text-indigo-300"
              href="/settings"
            >
              Manage job boards and backups
            </Link>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full bg-white px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-black/30 dark:text-indigo-300">
          <Sparkles className="h-3.5 w-3.5" /> 5 platforms supported
        </span>
      </div>
    </section>
  );
}
