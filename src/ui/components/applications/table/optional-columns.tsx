import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import type { ApplicationTableRow } from "@/ui/components/applications/applications-table";

/** Extra columns the user can switch on while the table is in full screen. */
export const OPTIONAL_COLUMNS = [
  { key: "employmentType", label: "Employment type", value: (row: ApplicationTableRow) => row.employmentType || "—" },
  { key: "salary", label: "Salary", value: (row: ApplicationTableRow) => row.salary || "—" },
  {
    key: "companyLocation",
    label: "Company location",
    value: (row: ApplicationTableRow) => row.companyLocation || "—",
  },
  { key: "source", label: "Added via", value: (row: ApplicationTableRow) => row.source },
] as const;

export type OptionalColumn = (typeof OPTIONAL_COLUMNS)[number];
export type OptionalColumnKey = OptionalColumn["key"];

/** "Columns" button with a checkbox list of the optional columns. */
export function ColumnChooser({
  visible,
  onChange,
}: {
  visible: OptionalColumnKey[];
  onChange: (update: (current: OptionalColumnKey[]) => OptionalColumnKey[]) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Choose table columns"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:bg-[#1E2028] dark:text-zinc-300 dark:hover:bg-white/10"
      >
        <SlidersHorizontal className="h-3.5 w-3.5" /> Columns
      </button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-52 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-white/10 dark:bg-[#1C1E24]">
          <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-zinc-500">
            Show columns
          </p>
          {OPTIONAL_COLUMNS.map((column) => (
            <label
              key={column.key}
              className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50 dark:text-zinc-200 dark:hover:bg-white/5"
            >
              <input
                type="checkbox"
                checked={visible.includes(column.key)}
                onChange={(event) =>
                  onChange((current) =>
                    event.target.checked ? [...current, column.key] : current.filter((key) => key !== column.key),
                  )
                }
                className="h-3.5 w-3.5 rounded accent-indigo-600"
              />
              {column.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
