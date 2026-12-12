import { useRouter, useSearchParams } from "@/ui/navigation";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, Minimize2 } from "lucide-react";
import { STATUS_LABEL, type ApplicationStatus } from "@/applications/status";
import { ApplicationDrawer } from "@/ui/components/applications/application-drawer";
import { useToast } from "@/ui/components/ui/toaster";
import { SortHeader, type SortableColumn } from "@/ui/components/applications/table/sort-header";
import {
  ColumnChooser,
  OPTIONAL_COLUMNS,
  type OptionalColumnKey,
} from "@/ui/components/applications/table/optional-columns";
import { BulkActionsBar } from "@/ui/components/applications/table/bulk-actions-bar";
import { useRowSelection } from "@/ui/components/applications/table/use-row-selection";
import { ApplicationRow } from "@/ui/components/applications/table/application-row";
import type { ApplicationTableRow } from "@/ui/components/applications/table/types";
import { cn } from "@/ui/utils";
import { bulkApplications, changeApplicationStatus, type ApplicationSortField, type SortDirection } from "@/ui/data";

export type { ApplicationTableRow };

const SORTABLE_COLUMNS: SortableColumn[] = [
  { key: "jobTitle", label: "Position" },
  { key: "platform", label: "Platform" },
  { key: "appliedAt", label: "Applied" },
  { key: "progress", label: "Progress" },
  { key: "status", label: "Status" },
];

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
  const router = useRouter();
  const params = useSearchParams();
  const { toast } = useToast();

  const [rows, setRows] = useState<ApplicationTableRow[]>(initialItems);
  const [openSortMenu, setOpenSortMenu] = useState<ApplicationSortField | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState<OptionalColumnKey[]>([]);
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);

  const { selectedIds, allSelected, toggleAll, toggleOne, clear: clearSelection } = useRowSelection(rows, initialItems);

  useEffect(() => {
    setRows(initialItems);
  }, [initialItems]);

  useEffect(() => {
    if (!openSortMenu) return;
    const close = () => setOpenSortMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [openSortMenu]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const startIndex = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(total, (page - 1) * pageSize + rows.length);

  function setQuery(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    router.push(`/applications?${next.toString()}`);
  }

  function applySort(field: ApplicationSortField, dir: SortDirection) {
    setOpenSortMenu(null);
    setQuery({ sortBy: field, sortDir: dir, page: null });
  }

  function resetSort() {
    setOpenSortMenu(null);
    setQuery({ sortBy: null, sortDir: null, page: null });
  }

  async function inlineStatusChange(id: string, nextStatus: ApplicationStatus) {
    const prevRow = rows.find((r) => r.id === id);
    if (!prevRow || prevRow.status === nextStatus) return;

    setRowBusyId(id);
    setRows((cur) => cur.map((r) => (r.id === id ? { ...r, status: nextStatus } : r)));
    try {
      await changeApplicationStatus(id, nextStatus);
      toast(`Status updated to ${STATUS_LABEL[nextStatus]}`);
      router.refresh();
    } catch {
      setRows((cur) => cur.map((r) => (r.id === id ? { ...r, status: prevRow.status } : r)));
      toast("Failed to update status", "error");
    } finally {
      setRowBusyId(null);
    }
  }

  async function handleBulkStatus(status: ApplicationStatus) {
    if (!selectedIds.size) return;
    setBulkBusy(true);
    try {
      const ids = [...selectedIds];
      const data = await bulkApplications({ action: "status", ids, status });
      setRows((cur) => cur.map((r) => (selectedIds.has(r.id) ? { ...r, status } : r)));
      clearSelection();
      toast(
        `Updated ${data.updated ?? ids.length} application${ids.length === 1 ? "" : "s"} to ${STATUS_LABEL[status]}`,
      );
      router.refresh();
    } catch {
      toast("Bulk status update failed", "error");
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleBulkDelete() {
    if (!selectedIds.size) return;
    const count = selectedIds.size;
    if (!confirm(`Delete ${count} selected application${count === 1 ? "" : "s"}?`)) {
      return;
    }
    setBulkBusy(true);
    try {
      const ids = [...selectedIds];
      await bulkApplications({ action: "delete", ids });
      setRows((cur) => cur.filter((r) => !selectedIds.has(r.id)));
      clearSelection();
      toast(`Deleted ${count} application${count === 1 ? "" : "s"}`);
      router.refresh();
    } catch {
      toast("Bulk delete failed", "error");
    } finally {
      setBulkBusy(false);
    }
  }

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
        onSort={(dir) => applySort(key, dir)}
        onReset={resetSort}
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
        {/* Table Count & Controls Topbar (Data Table UI Kit style) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-white/10">
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Showing{" "}
            <span className="font-semibold text-[#1C1C1C] tabular-nums dark:text-white">
              {startIndex}–{endIndex}
            </span>{" "}
            from <span className="font-semibold text-[#1C1C1C] tabular-nums dark:text-white">{total}</span> results
          </p>

          <div className="flex items-center gap-2">
            {selectedIds.size > 0 && (
              <BulkActionsBar
                count={selectedIds.size}
                busy={bulkBusy}
                onStatus={(status) => void handleBulkStatus(status)}
                onDelete={() => void handleBulkDelete()}
                onClear={clearSelection}
              />
            )}

            {fullscreen && <ColumnChooser visible={visibleColumns} onChange={setVisibleColumns} />}
            <button
              type="button"
              onClick={() => setFullscreen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:bg-[#1E2028] dark:text-zinc-300 dark:hover:bg-white/10"
              title={fullscreen ? "Exit full screen" : "Full screen table"}
            >
              {fullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Exit</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Expand</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/[0.02] dark:text-zinc-400">
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    aria-label="Select all rows"
                    className="h-3.5 w-3.5 rounded border-slate-300 accent-indigo-600 dark:border-white/20"
                  />
                </th>

                {SORTABLE_COLUMNS.slice(0, 3).map((col) => sortHeader(col.key))}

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
                  selected={selectedIds.has(app.id)}
                  busy={rowBusyId === app.id}
                  onOpen={() => setDrawerId(app.id)}
                  onToggle={() => toggleOne(app.id)}
                  onStatusChange={(status) => void inlineStatusChange(app.id, status)}
                />
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs dark:border-white/10">
            <span className="text-slate-500 dark:text-zinc-400">
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setQuery({ page: String(page - 1) })}
                className="btn-secondary !px-2.5 !py-1 !text-xs"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setQuery({ page: String(page + 1) })}
                className="btn-secondary !px-2.5 !py-1 !text-xs"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      <ApplicationDrawer
        applicationId={drawerId}
        onClose={() => setDrawerId(null)}
        onStatusChanged={(id, status) => {
          setRows((cur) => cur.map((r) => (r.id === id ? { ...r, status } : r)));
          router.refresh();
        }}
        onDeleted={(id) => {
          setRows((cur) => cur.filter((r) => r.id !== id));
          router.refresh();
        }}
      />
    </>
  );
}
