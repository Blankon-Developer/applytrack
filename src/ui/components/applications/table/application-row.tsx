import type { MouseEvent } from "react";
import { ExternalLink } from "lucide-react";
import Link from "@/ui/navigation";
import { STATUS_LABEL, STATUS_STYLE, type ApplicationStatus } from "@/applications/status";
import { JobFlagBadges } from "@/ui/components/ui/job-flag-badge";
import { StageProgressBar } from "@/ui/components/applications/table/stage-progress-bar";
import type { OptionalColumn } from "@/ui/components/applications/table/optional-columns";
import type { ApplicationTableRow } from "@/ui/components/applications/table/types";
import type { ApplicationSortField } from "@/ui/data";
import { cn, formatAppliedDate } from "@/ui/utils";

const SORTED_CELL = "bg-[var(--table-sort-bg)]";

/** Cells with their own controls must not also open the drawer. */
const keepClickInCell = (e: MouseEvent) => e.stopPropagation();

/** One table row. Clicking anywhere outside the controls opens the drawer. */
export function ApplicationRow({
  app,
  sortBy,
  extraColumns,
  selected,
  busy,
  onOpen,
  onToggle,
  onStatusChange,
}: {
  app: ApplicationTableRow;
  sortBy: ApplicationSortField;
  extraColumns: readonly OptionalColumn[];
  selected: boolean;
  busy: boolean;
  onOpen: () => void;
  onToggle: () => void;
  onStatusChange: (status: ApplicationStatus) => void;
}) {
  return (
    <tr
      onClick={onOpen}
      className={cn(
        "cursor-pointer transition hover:bg-slate-50/90 dark:hover:bg-white/[0.03]",
        selected && "bg-violet-50/50 dark:bg-violet-500/10",
      )}
    >
      <td className="px-4 py-3" onClick={keepClickInCell}>
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggle}
          aria-label={`Select ${app.jobTitle}`}
          className="h-3.5 w-3.5 rounded border-slate-300 accent-indigo-600 dark:border-white/20"
        />
      </td>

      <td className={cn("max-w-[280px] px-4 py-3", sortBy === "jobTitle" && SORTED_CELL)}>
        <p className="truncate font-semibold text-[#1C1C1C] dark:text-zinc-100">{app.jobTitle}</p>
        <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
          {app.companyName}
          {app.source === "EXTENSION" && (
            <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              AUTO
            </span>
          )}
        </p>
      </td>

      <td
        className={cn(
          "px-4 py-3 text-xs font-medium text-slate-600 dark:text-zinc-300",
          sortBy === "platform" && SORTED_CELL,
        )}
      >
        <span className="inline-flex rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-white/10 dark:text-zinc-200">
          {app.platform}
        </span>
      </td>

      <td
        className={cn(
          "px-4 py-3 text-xs text-slate-500 tabular-nums dark:text-zinc-400",
          sortBy === "appliedAt" && SORTED_CELL,
        )}
      >
        {formatAppliedDate(app)}
      </td>

      <td className="px-4 py-3 text-xs text-slate-600 dark:text-zinc-300">
        {app.location || (app.companyLocation ? `Company: ${app.companyLocation}` : "—")}
      </td>

      {extraColumns.map((column) => (
        <td key={column.key} className="px-4 py-3 text-xs text-slate-600 dark:text-zinc-300">
          {column.value(app)}
        </td>
      ))}

      <td className="hidden px-4 py-3 lg:table-cell">
        <StageProgressBar status={app.status} />
      </td>

      <td className={cn("px-4 py-3", sortBy === "status" && SORTED_CELL)} onClick={keepClickInCell}>
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label={`Status for ${app.jobTitle}`}
            value={app.status}
            disabled={busy}
            onChange={(e) => onStatusChange(e.target.value as ApplicationStatus)}
            className={cn(
              "cursor-pointer rounded-full border-0 px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset outline-none transition",
              STATUS_STYLE[app.status],
            )}
          >
            {Object.entries(STATUS_LABEL).map(([val, label]) => (
              <option key={val} value={val} className="bg-white text-slate-900 dark:bg-[#1C1E24] dark:text-zinc-100">
                {label}
              </option>
            ))}
          </select>
          <JobFlagBadges jobClosed={app.jobClosed} jobFlag={app.jobFlag} />
        </div>
      </td>

      <td className="px-4 py-3 text-right" onClick={keepClickInCell}>
        <div className="inline-flex items-center gap-1">
          <Link
            href={`/applications/${app.id}`}
            className="rounded-lg px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/10"
          >
            Detail
          </Link>
          {app.jobUrl && (
            <a
              href={app.jobUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open job posting for ${app.jobTitle}`}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600 dark:text-zinc-500 dark:hover:bg-white/10 dark:hover:text-indigo-400"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </td>
    </tr>
  );
}
