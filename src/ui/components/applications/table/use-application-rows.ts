import { useEffect, useState } from "react";
import { STATUS_LABEL, type ApplicationStatus } from "@/applications/status";
import { useRouter } from "@/ui/navigation";
import { useToast } from "@/ui/components/ui/toaster";
import { useRowSelection } from "@/ui/components/applications/table/use-row-selection";
import type { ApplicationTableRow } from "@/ui/components/applications/table/types";
import { bulkApplications, changeApplicationStatus } from "@/ui/data";

const plural = (count: number) => (count === 1 ? "" : "s");

/**
 * The rows on the current page plus every action that changes them.
 * Changes are applied to the local rows straight away and then the page data
 * is refreshed from the vault, so the table never waits on a reload.
 */
export function useApplicationRows(initialItems: ApplicationTableRow[]) {
  const router = useRouter();
  const { toast } = useToast();
  const [rows, setRows] = useState<ApplicationTableRow[]>(initialItems);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);
  const selection = useRowSelection(rows, initialItems);
  const { selectedIds } = selection;

  useEffect(() => {
    setRows(initialItems);
  }, [initialItems]);

  function setStatus(match: (row: ApplicationTableRow) => boolean, status: ApplicationStatus) {
    setRows((cur) => cur.map((row) => (match(row) ? { ...row, status } : row)));
  }

  function removeRows(match: (row: ApplicationTableRow) => boolean) {
    setRows((cur) => cur.filter((row) => !match(row)));
  }

  /** Optimistic status change from the row's own select; rolled back if saving fails. */
  async function changeStatus(id: string, nextStatus: ApplicationStatus) {
    const prevRow = rows.find((r) => r.id === id);
    if (!prevRow || prevRow.status === nextStatus) return;

    setRowBusyId(id);
    setStatus((row) => row.id === id, nextStatus);
    try {
      await changeApplicationStatus(id, nextStatus);
      toast(`Status updated to ${STATUS_LABEL[nextStatus]}`);
      router.refresh();
    } catch {
      setStatus((row) => row.id === id, prevRow.status);
      toast("Failed to update status", "error");
    } finally {
      setRowBusyId(null);
    }
  }

  async function bulkStatus(status: ApplicationStatus) {
    if (!selectedIds.size) return;
    setBulkBusy(true);
    try {
      const ids = [...selectedIds];
      const data = await bulkApplications({ action: "status", ids, status });
      setStatus((row) => selectedIds.has(row.id), status);
      selection.clear();
      toast(`Updated ${data.updated ?? ids.length} application${plural(ids.length)} to ${STATUS_LABEL[status]}`);
      router.refresh();
    } catch {
      toast("Bulk status update failed", "error");
    } finally {
      setBulkBusy(false);
    }
  }

  async function bulkDelete() {
    if (!selectedIds.size) return;
    const count = selectedIds.size;
    if (!confirm(`Delete ${count} selected application${plural(count)}?`)) return;
    setBulkBusy(true);
    try {
      await bulkApplications({ action: "delete", ids: [...selectedIds] });
      removeRows((row) => selectedIds.has(row.id));
      selection.clear();
      toast(`Deleted ${count} application${plural(count)}`);
      router.refresh();
    } catch {
      toast("Bulk delete failed", "error");
    } finally {
      setBulkBusy(false);
    }
  }

  /** The drawer already saved the change; mirror it locally. */
  function statusChangedElsewhere(id: string, status: ApplicationStatus) {
    setStatus((row) => row.id === id, status);
    router.refresh();
  }

  function deletedElsewhere(id: string) {
    removeRows((row) => row.id === id);
    router.refresh();
  }

  return {
    rows,
    selection,
    bulkBusy,
    rowBusyId,
    changeStatus,
    bulkStatus,
    bulkDelete,
    statusChangedElsewhere,
    deletedElsewhere,
  };
}
