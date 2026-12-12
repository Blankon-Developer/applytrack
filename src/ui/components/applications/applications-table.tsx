import { useRouter, useSearchParams } from "@/ui/navigation";
import { useState } from "react";
import { ApplicationDrawer } from "@/ui/components/applications/application-drawer";
import { ApplicationRow } from "@/ui/components/applications/table/application-row";
import { BulkActionsBar } from "@/ui/components/applications/table/bulk-actions-bar";
import {
  ColumnChooser,
  OPTIONAL_COLUMNS,
  type OptionalColumnKey,
} from "@/ui/components/applications/table/optional-columns";
import { SortHeader, useOpenSortMenu, type SortableColumn } from "@/ui/components/applications/table/sort-header";
import { FullscreenButton, Pagination, ResultRange } from "@/ui/components/applications/table/table-controls";
import type { ApplicationTableRow } from "@/ui/components/applications/table/types";
import { useApplicationRows } from "@/ui/components/applications/table/use-application-rows";
import { cn } from "@/ui/utils";
import type { ApplicationSortField, SortDirection } from "@/ui/data";

export type { ApplicationTableRow };

const SORTABLE_COLUMNS: SortableColumn[] = [
  { key: "jobTitle", label: "Position" },
  { key: "platform", label: "Platform" },
  { key: "appliedAt", label: "Applied" },
  { key: "progress", label: "Progress" },
  { key: "status", label: "Status" },
];

/** Sorting and paging live in the URL so the list page can reload with the same view. */
function useListQuery() {
  const router = useRouter();
  const params = useSearchParams();
  return (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    router.push(`/applications?${next.toString()}`);
  };
}

export function ApplicationsTable({
  initialItems,
  total,
  page,
  pageSize,
  sortBy,
  sortDir,
}: {
  initialItems: ApplicationTableRow[];
  total: number;
  page: number;
  pageSize: number;
  sortBy: ApplicationSortField;
  sortDir: SortDirection;
}) {
  const setQuery = useListQuery();
  const table = useApplicationRows(initialItems);
  const { rows, selection } = table;
  const [openSortMenu, setOpenSortMenu] = useOpenSortMenu();
  const [fullscreen, setFullscreen] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<OptionalColumnKey[]>([]);
  const [drawerId, setDrawerId] = useState<string | null>(null);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const shownColumns = fullscreen ? OPTIONAL_COLUMNS.filter((column) => visibleColumns.includes(column.key)) : [];

  function sortHeader(key: ApplicationSortField, className?: string) {
    const column = SORTABLE_COLUMNS.find((item) => item.key === key)!;
    return (
      <SortHeader
        key={key}
        column={column}
        className={className}
        sortBy={sortBy}
        sortDir={sortDir}
        open={openSortMenu === key}
        onToggle={() => setOpenSortMenu((cur) => (cur === key ? null : key))}
        onSort={(dir) => {
          setOpenSortMenu(null);
          setQuery({ sortBy: key, sortDir: dir, page: null });
        }}
        onReset={() => {
          setOpenSortMenu(null);
          setQuery({ sortBy: null, sortDir: null, page: null });
        }}
      />
    );
  }

  return (
    <>
      <div
        className={cn(
          "card flex flex-col overflow-hidden transition-all",
          fullscreen && "fixed inset-3 z-40 rounded-2xl shadow-2xl dark:bg-[#16171C]",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-white/10">
          <ResultRange page={page} pageSize={pageSize} shown={rows.length} total={total} />
          <div className="flex items-center gap-2">
            {selection.selectedIds.size > 0 && (
              <BulkActionsBar
                count={selection.selectedIds.size}
                busy={table.bulkBusy}
                onStatus={(status) => void table.bulkStatus(status)}
                onDelete={() => void table.bulkDelete()}
                onClear={selection.clear}
              />
            )}
            {fullscreen && <ColumnChooser visible={visibleColumns} onChange={setVisibleColumns} />}
            <FullscreenButton fullscreen={fullscreen} onToggle={() => setFullscreen((v) => !v)} />
          </div>
        </div>

        <div className="flex-1 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-zinc-400">
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={selection.allSelected}
                    onChange={selection.toggleAll}
                    aria-label="Select all rows"
                    className="h-3.5 w-3.5 rounded border-slate-300 accent-indigo-600 dark:border-white/20"
                  />
                </th>
                {sortHeader("jobTitle")}
                {sortHeader("platform")}
                {sortHeader("appliedAt")}
                <th scope="col" className="px-4 py-3">
                  Location
                </th>
                {shownColumns.map((column) => (
                  <th key={column.key} className="px-4 py-3">
                    {column.label}
                  </th>
                ))}
                {sortHeader("progress", "hidden lg:table-cell")}
                {sortHeader("status")}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {rows.map((app) => (
                <ApplicationRow
                  key={app.id}
                  app={app}
                  sortBy={sortBy}
                  extraColumns={shownColumns}
                  selected={selection.selectedIds.has(app.id)}
                  busy={table.rowBusyId === app.id}
                  onOpen={() => setDrawerId(app.id)}
                  onToggle={() => selection.toggleOne(app.id)}
                  onStatusChange={(status) => void table.changeStatus(app.id, status)}
                />
              ))}
            </tbody>
          </table>
        </div>

        <Pagination page={page} totalPages={totalPages} onPage={(next) => setQuery({ page: String(next) })} />
      </div>

      <ApplicationDrawer
        applicationId={drawerId}
        onClose={() => setDrawerId(null)}
        onStatusChanged={table.statusChangedElsewhere}
        onDeleted={table.deletedElsewhere}
      />
    </>
  );
}
