import { useState } from "react";
import { PageHeader } from "@/ui/components/ui/primitives";
import { useToast } from "@/ui/components/ui/toaster";
import { lockDurations } from "../../applications/model.ts";
import { boards } from "../../job-boards/platforms.ts";
import type { Settings } from "../../applications/types.ts";
import { request } from "../data.ts";
import { Backup } from "./backup.tsx";
import { Board } from "./board-access.tsx";
import { ExcelTransfer } from "./excel-transfer.tsx";
import { Form, Panel } from "./form-parts.tsx";
import { Security } from "./security.tsx";

function LockPreferences({ settings }: { settings: Settings }) {
  const { toast } = useToast();
  return (
    <Panel title="Lock and notifications">
      <Form
        title="Save preferences"
        onSubmit={async (fields) => {
          const duration = fields.get("lockMinutes");
          await request("settings", {
            lockMinutes: duration === "never" ? null : Number(duration),
            notifications: fields.has("notifications"),
          });
          toast("Preferences saved");
        }}
      >
        <label className="block">
          <span className="label">Lock after inactivity</span>
          <select
            className="input"
            name="lockMinutes"
            key={settings.lockMinutes ?? "never"}
            defaultValue={settings.lockMinutes ?? "never"}
          >
            {lockDurations.map((value) =>
              value === null ? (
                <option key="never" value="never">
                  No time limit
                </option>
              ) : (
                <option key={value} value={value}>
                  {value} minutes
                </option>
              ),
            )}
          </select>
        </label>
        <p className="text-xs text-slate-500 dark:text-zinc-400">
          No time limit disables inactivity locking. Closing Chrome still locks ApplyTrack, and you can lock it manually
          anytime.
        </p>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="notifications"
            key={String(settings.notifications)}
            defaultChecked={settings.notifications}
          />
          Show generic follow-up notifications while unlocked
        </label>
      </Form>
    </Panel>
  );
}

function DeleteLocalData() {
  const [confirming, setConfirming] = useState(false);
  return (
    <Panel title="Delete local data">
      <p className="text-sm text-slate-500 dark:text-zinc-400">
        This permanently removes the data in this Chrome profile.
      </p>
      {confirming ? (
        <Form
          title="Delete local data"
          danger
          onSubmit={(fields) => request("reset", { confirmation: fields.get("confirmation") })}
        >
          <label className="block">
            <span className="label">Type DELETE to confirm</span>
            <input className="input" name="confirmation" required autoComplete="off" />
          </label>
          <button className="btn-ghost" type="button" onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </Form>
      ) : (
        <button className="btn-danger" onClick={() => setConfirming(true)}>
          Delete all local data
        </button>
      )}
    </Panel>
  );
}

function JobBoards({ settings }: { settings: Settings }) {
  return (
    <Panel title="Job boards" wide>
      <p className="text-sm text-slate-500 dark:text-zinc-400">
        Allow access per site. To sync history, open a signed-in job board tab and use the popup. Auto-capture pauses
        while ApplyTrack is locked.
      </p>
      {Object.entries(boards).map(([platform, origins]) => (
        <Board
          key={platform}
          platform={platform}
          origins={origins}
          enabled={settings.autoCapture?.[platform] === true}
        />
      ))}
    </Panel>
  );
}

export function LocalSettings({ settings }: { settings: Settings }) {
  return (
    <div className="space-y-6">
      <PageHeader title="Local settings" description="Manage your password, backups, and job board permissions." />
      <div className="grid gap-4 lg:grid-cols-2">
        <LockPreferences settings={settings} />
        <Security />
        <Backup lastBackupAt={settings.lastBackupAt} />
        <ExcelTransfer />
        <DeleteLocalData />
        <JobBoards settings={settings} />
      </div>
    </div>
  );
}
