import { useEffect, useState } from "react";

/**
 * Checkbox selection for the rows on the current page. The selection is
 * cleared whenever `resetKey` changes, i.e. when a new page of rows arrives.
 */
export function useRowSelection(rows: { id: string }[], resetKey: unknown) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setSelectedIds(new Set());
  }, [resetKey]);

  const allSelected = rows.length > 0 && selectedIds.size === rows.length;

  function toggleAll() {
    setSelectedIds(selectedIds.size === rows.length ? new Set() : new Set(rows.map((row) => row.id)));
  }

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function clear() {
    setSelectedIds(new Set());
  }

  return { selectedIds, allSelected, toggleAll, toggleOne, clear };
}
