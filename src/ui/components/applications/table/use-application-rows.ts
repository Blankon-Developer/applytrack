import { useEffect, useState } from "react";
import { STATUS_LABEL, type ApplicationStatus } from "@/applications/status";
import { useRouter } from "@/ui/navigation";
import { useToast } from "@/ui/components/ui/toaster";
import { useRowSelection } from "@/ui/components/applications/table/use-row-selection";
import type { ApplicationTableRow } from "@/ui/components/applications/table/types";
import { bulkApplications, changeApplicationStatus } from "@/ui/data";

const plural = (count: number) => (count === 1 ? "" : "s");

type Match = (row: ApplicationTableRow) => boolean;
const withStatus = (match: Match, status: ApplicationStatus) => (rows: ApplicationTableRow[]) =>
  rows.map((row) => (match(row) ? { ...row, status } : row));
const without = (match: Match) => (rows: ApplicationTableRow[]) => rows.filter((row) => !match(row));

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

  /** Optimistic status change from the row's own select; rolled back if saving fails. */
  async function changeStatus(id: string, nextStatus: ApplicationStatus) {
    const prevRow = rows.find((r) => r.id === id);
    if (!prevRow || prevRow.status === nextStatus) return;

    setRowBusyId(id);
    setRows(withStatus((row) => row.id === id, nextStatus));
    try {
      await changeApplicationStatus(id, nextStatus);
      toast(`Status updated to ${STATUS_LABEL[nextStatus]}`);
      router.refresh();
    } catch {
      setRows(withStatus((row) => row.id === id, prevRow.status));
      toast("Failed to update status", "error");
    } finally {
      setRowBusyId(null);
    }
  }

  /** Runs a bulk action on the selection; the action applies it locally and returns the toast text. */
  async function runBulk(action: (ids: string[]) => Promise<string>, failure: string) {
    if (!selectedIds.size) return;
    setBulkBusy(true);
    try {
      const message = await action([...selectedIds]);
      selection.clear();
      toast(message);
      router.refresh();
    } catch {
      toast(failure, "error");
    } finally {
      setBulkBusy(false);
    }
  }

  function bulkStatus(status: ApplicationStatus) {
    return runBulk(async (ids) => {
      const data = await bulkApplications({ action: "status", ids, status });
      setRows(withStatus((row) => selectedIds.has(row.id), status));
      return `Updated ${data.updated ?? ids.length} application${plural(ids.length)} to ${STATUS_LABEL[status]}`;
    }, "Bulk status update failed");
  }

  function bulkDelete() {
    const count = selectedIds.size;
    if (!count || !confirm(`Delete ${count} selected application${plural(count)}?`)) return Promise.resolve();
    return runBulk(async (ids) => {
      await bulkApplications({ action: "delete", ids });
      setRows(without((row) => selectedIds.has(row.id)));
      return `Deleted ${count} application${plural(count)}`;
    }, "Bulk delete failed");
  }

  /** The drawer already saved the change; mirror it locally. */
  function statusChangedElsewhere(id: string, status: ApplicationStatus) {
    setRows(withStatus((row) => row.id === id, status));
    router.refresh();
  }

  function deletedElsewhere(id: string) {
    setRows(without((row) => row.id === id));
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
