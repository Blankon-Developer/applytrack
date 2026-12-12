import { useState } from "react";
import { useToast } from "@/ui/components/ui/toaster";
import { readData, request } from "../data.ts";
import { Form, Panel, downloadFile } from "./form-parts.tsx";

type ExcelPreview = { rows: unknown[]; added: number; duplicates: number; revision?: number };

export function ExcelTransfer() {
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [preview, setPreview] = useState<ExcelPreview | null>(null);
  const { toast } = useToast();

  async function exportExcel() {
    setExporting(true);
    try {
      const { writeApplicationsWorkbook } = await import("../spreadsheet.ts");
      const { applications } = await readData();
      const workbook = await writeApplicationsWorkbook(applications);
      downloadFile(workbook, "applytrack-applications-" + new Date().toISOString().slice(0, 10) + ".xlsx");
      toast("Excel workbook prepared");
    } catch (error) {
      toast((error as Error).message, "error");
    } finally {
      setExporting(false);
    }
  }

  return (
    <Panel title="Excel import and export">
      <p className="text-sm text-slate-500 dark:text-zinc-400">
        Export your applications as an unencrypted Excel file. The workbook can also serve as an import template.
      </p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary" type="button" disabled={exporting} onClick={exportExcel}>
          {exporting ? "Preparing Excel…" : "Export Excel"}
        </button>
        <button
          className="btn-secondary"
          type="button"
          aria-expanded={importOpen}
          onClick={() => {
            setImportOpen(!importOpen);
            setPreview(null);
          }}
        >
          Import Excel
        </button>
      </div>
      {importOpen && !preview && (
        <Form
          title="Preview Excel import"
          onSubmit={async (fields) => {
            const file = fields.get("excelFile") as File | null;
            if (!file?.size || file.size > 10_000_000 || !/\.xlsx$/i.test(file.name)) {
              throw new Error("Choose an .xlsx workbook up to 10 MB.");
            }
            const { readApplicationsWorkbook } = await import("../spreadsheet.ts");
            const rows = await readApplicationsWorkbook(await file.arrayBuffer());
            if (!rows.length) throw new Error("The workbook has no applications to import.");
            setPreview({ rows, ...(await request<Omit<ExcelPreview, "rows">>("preview-excel-import", { rows })) });
          }}
        >
          <label className="block">
            <span className="label">Excel workbook</span>
            <input className="input" type="file" name="excelFile" accept=".xlsx" required />
          </label>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Include Job Title, Company, and Platform in the first row. Dates can be Excel dates or YYYY-MM-DD.
          </p>
        </Form>
      )}
      {importOpen && preview && (
        <Form
          key="confirm-excel"
          title="Import applications"
          disabled={!preview.added}
          onSubmit={async () => {
            const { added } = await request<{ added: number }>("import-excel", {
              rows: preview.rows,
              revision: preview.revision,
            });
            setImportOpen(false);
            setPreview(null);
            toast("Imported " + added + (added === 1 ? " application" : " applications"));
          }}
        >
          <p className="text-sm" role="status">
            {preview.added} new · {preview.duplicates} {preview.duplicates === 1 ? "duplicate" : "duplicates"} to skip
          </p>
          <button className="btn-secondary" type="button" onClick={() => setPreview(null)}>
            Choose another file
          </button>
        </Form>
      )}
    </Panel>
  );
}
