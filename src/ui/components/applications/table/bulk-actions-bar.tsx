import { Trash2, X } from "lucide-react";
import { STATUS_LABEL, type ApplicationStatus } from "@/applications/status";

/** Shown above the table while rows are selected: bulk status change, delete and clear. */
export function BulkActionsBar({
  count,
  busy,
  onStatus,
  onDelete,
  onClear,
}: {
  count: number;
  busy: boolean;
  onStatus: (status: ApplicationStatus) => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-violet-50/80 px-2.5 py-1 text-xs dark:border-violet-500/30 dark:bg-violet-500/15">
      <span className="font-semibold text-violet-700 dark:text-violet-300">{count} selected</span>
      <select
        aria-label="Bulk change status"
        disabled={busy}
        defaultValue=""
        onChange={(e) => {
          if (e.target.value) {
            onStatus(e.target.value as ApplicationStatus);
            // Return to the placeholder so the same status can be picked again.
            e.target.value = "";
          }
        }}
        className="rounded-lg border border-violet-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 outline-none dark:border-white/10 dark:bg-[#16171C] dark:text-zinc-200"
      >
        <option value="" disabled>
          Set status…
        </option>
        {Object.entries(STATUS_LABEL).map(([val, label]) => (
          <option key={val} value={val}>
            {label}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={busy}
        onClick={onDelete}
        className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-semibold text-rose-600 hover:bg-rose-100/70 dark:text-rose-300 dark:hover:bg-rose-500/20"
      >
        <Trash2 className="h-3 w-3" /> Delete
      </button>
      <button
        type="button"
        onClick={onClear}
        className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:text-zinc-400 dark:hover:text-zinc-200"
        aria-label="Clear selection"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
