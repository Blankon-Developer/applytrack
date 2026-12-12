import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from "lucide-react";

const NUMBER = "font-semibold text-[#1C1C1C] tabular-nums dark:text-white";

/** "Showing 1–20 from 57 results" above the table. */
export function ResultRange({
  page,
  pageSize,
  shown,
  total,
}: {
  page: number;
  pageSize: number;
  shown: number;
  total: number;
}) {
  const first = (page - 1) * pageSize;
  const startIndex = total === 0 ? 0 : first + 1;
  const endIndex = Math.min(total, first + shown);
  return (
    <p className="text-xs text-slate-500 dark:text-zinc-400">
      Showing{" "}
      <span className={NUMBER}>
        {startIndex}–{endIndex}
      </span>{" "}
      from <span className={NUMBER}>{total}</span> results
    </p>
  );
}

export function FullscreenButton({ fullscreen, onToggle }: { fullscreen: boolean; onToggle: () => void }) {
  const Icon = fullscreen ? Minimize2 : Maximize2;
  return (
    <button
      type="button"
      onClick={onToggle}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:bg-[#1E2028] dark:text-zinc-300 dark:hover:bg-white/10"
      title={fullscreen ? "Exit full screen" : "Full screen table"}
    >
      <Icon className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">{fullscreen ? "Exit" : "Expand"}</span>
    </button>
  );
}

/** Prev/next footer, hidden when everything fits on one page. */
export function Pagination({
  page,
  totalPages,
  onPage,
}: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs dark:border-white/10">
      <span className="text-slate-500 dark:text-zinc-400">
        Page {page} of {totalPages}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className="btn-secondary !px-2.5 !py-1 !text-xs"
        >
          <ChevronLeft className="h-3.5 w-3.5" /> Prev
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
          className="btn-secondary !px-2.5 !py-1 !text-xs"
        >
          Next <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
