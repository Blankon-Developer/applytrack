import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { ApplicationSortField, SortDirection } from "@/ui/data";
import { cn } from "@/ui/utils";

export type SortableColumn = { key: ApplicationSortField; label: string };

const ACTIVE_OPTION = "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300";
const OPTION =
  "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-100 dark:hover:bg-white/5";

/** Which column's sort menu is open; any click outside a menu closes it. */
export function useOpenSortMenu() {
  const [openMenu, setOpenMenu] = useState<ApplicationSortField | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const close = () => setOpenMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [openMenu]);

  return [openMenu, setOpenMenu] as const;
}

function SortIcon({ sorted, dir }: { sorted: boolean; dir: SortDirection }) {
  if (!sorted) return <ArrowUpDown className="h-3 w-3 opacity-45" />;
  return dir === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />;
}

/**
 * Column header with a small menu to sort ascending, descending or reset.
 * Clicks inside stop propagating so the table's window click listener only
 * closes the menu when the user clicks elsewhere.
 */
export function SortHeader({
  column,
  sortBy,
  sortDir,
  open,
  onToggle,
  onSort,
  onReset,
  className,
}: {
  column: SortableColumn;
  sortBy: ApplicationSortField;
  sortDir: SortDirection;
  open: boolean;
  onToggle: () => void;
  onSort: (dir: SortDirection) => void;
  onReset: () => void;
  className?: string;
}) {
  const isSorted = sortBy === column.key;
  return (
    <th
      className={cn(
        "relative px-4 py-3 select-none",
        className,
        isSorted && "border-t-2 border-t-violet-500 bg-[var(--table-sort-bg)] text-violet-700 dark:text-violet-300",
      )}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider hover:text-[#1C1C1C] dark:hover:text-white"
      >
        <span>{column.label}</span>
        <SortIcon sorted={isSorted} dir={sortDir} />
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute left-3 top-full z-20 mt-1 w-40 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 text-xs font-medium normal-case tracking-normal text-slate-700 shadow-lg dark:border-white/10 dark:bg-[#1C1E24] dark:text-zinc-200"
        >
          <button
            type="button"
            onClick={() => onSort("asc")}
            className={cn(OPTION, isSorted && sortDir === "asc" && ACTIVE_OPTION)}
          >
            <ArrowUp className="h-3.5 w-3.5" /> Ascending
          </button>
          <button
            type="button"
            onClick={() => onSort("desc")}
            className={cn(OPTION, isSorted && sortDir === "desc" && ACTIVE_OPTION)}
          >
            <ArrowDown className="h-3.5 w-3.5" /> Descending
          </button>
          {isSorted && (
            <button
              type="button"
              onClick={onReset}
              className="mt-0.5 flex w-full items-center gap-2 border-t border-slate-100 px-2.5 py-1.5 text-left text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:border-white/10 dark:text-zinc-500 dark:hover:bg-white/5"
            >
              Reset sort
            </button>
          )}
        </div>
      )}
    </th>
  );
}
