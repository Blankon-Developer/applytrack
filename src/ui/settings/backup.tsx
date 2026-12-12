import { useState } from "react";
import { useToast } from "@/ui/components/ui/toaster";
import { readBackupFile } from "../../vault/backup-file.ts";
import { request } from "../data.ts";
import { Form, Panel, Password, downloadFile, matching } from "./form-parts.tsx";

/** What "preview-import" reports about a backup before it is imported. */
type ImportPreview = {
  revision: number;
  applications: number;
  totalReminders: number;
  added: number;
  conflicts: number;
};
/** What "preview-excel-import" reports, kept with the rows for the import itself. */

export function Backup({ lastBackupAt }: { lastBackupAt?: string }) {
  const [mode, setMode] = useState("");
  const [preview, setPreview] = useState<{ input: Record<string, unknown>; summary: ImportPreview } | null>(null);
  const { toast } = useToast();
  function choose(next: string) {
    setPreview(null);
    setMode(next);
  }
  return (
    <Panel title="Backup and restore">
      <p className="text-sm text-slate-500 dark:text-zinc-400">
        {lastBackupAt
          ? "Last backup prepared " + new Date(lastBackupAt).toLocaleDateString()
          : "No backup prepared yet."}
      </p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary" onClick={() => choose(mode === "export" ? "" : "export")}>
          Export backup
        </button>
        <button className="btn-secondary" onClick={() => choose(mode === "import" ? "" : "import")}>
          Import data
        </button>
      </div>
      {mode === "export" && (
        <Form
          title="Download encrypted backup"
          onSubmit={async (fields) => {
            const backup = await request("export", { passphrase: matching(fields, "passphrase") });
            const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
            downloadFile(blob, "applytrack-backup-" + new Date().toISOString().slice(0, 10) + ".json");
            choose("");
            toast("Encrypted backup prepared");
          }}
        >
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Save your backup passphrase separately from the file.
          </p>
          <Password name="passphrase" label="Backup passphrase (12+ characters)" minLength={12} />
          <Password name="confirmation" label="Confirm backup passphrase" minLength={12} />
        </Form>
      )}
      {mode === "import" && !preview && (
        <Form
          title="Preview import"
          onSubmit={async (fields) => {
            const input = {
              backup: await readBackupFile(fields.get("file") as File | null),
              passphrase: fields.get("passphrase"),
            };
            setPreview({ input, summary: await request<ImportPreview>("preview-import", input) });
          }}
        >
          <label className="block">
            <span className="label">ApplyTrack backup or legacy export</span>
            <input className="input" type="file" accept=".json" name="file" required />
          </label>
          <Password name="passphrase" label="Backup passphrase, if encrypted" optional />
        </Form>
      )}
      {mode === "import" && preview && (
        <Form
          title="Import data"
          onSubmit={async (fields) => {
            await request("import", { ...preview.input, mode: fields.get("mode"), revision: preview.summary.revision });
            choose("");
            toast("Import complete");
          }}
        >
          <p className="text-sm">
            {preview.summary.applications} applications and {preview.summary.totalReminders} reminders in this file.
            Merge adds {preview.summary.added} applications and preserves local details for {preview.summary.conflicts}{" "}
            differing matches.
          </p>
          <label className="block">
            <span className="label">Import method</span>
            <select className="input" name="mode">
              <option value="merge">Merge into current data</option>
              <option value="replace">Replace all local records</option>
            </select>
          </label>
          <p className="text-sm text-slate-500 dark:text-zinc-400">Replace overwrites local records and preferences.</p>
          <button className="btn-secondary" type="button" onClick={() => setPreview(null)}>
            Choose another file
          </button>
        </Form>
      )}
    </Panel>
  );
}
