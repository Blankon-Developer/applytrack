import { useEffect, useState } from "react";
import { useToast } from "@/ui/components/ui/toaster";
import { request } from "../data.ts";

export function Board({ platform, origins, enabled }: { platform: string; origins: string[]; enabled: boolean }) {
  const [granted, setGranted] = useState(false);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  useEffect(() => {
    let active = true;
    const refresh = () =>
      chrome.permissions
        .contains({ origins })
        .then((access) => {
          if (active) setGranted(access);
        })
        .catch(() => {});
    void refresh();
    chrome.permissions.onAdded.addListener(refresh);
    chrome.permissions.onRemoved.addListener(refresh);
    return () => {
      active = false;
      chrome.permissions.onAdded.removeListener(refresh);
      chrome.permissions.onRemoved.removeListener(refresh);
    };
  }, [origins]);

  const capturing = granted && enabled;
  async function change(remove: boolean) {
    setBusy(true);
    try {
      if (!remove && !granted && !(await chrome.permissions.request({ origins })))
        throw new Error("Site access was not granted.");
      await request("auto-capture", { platform, enabled: !remove && !capturing });
      if (remove) await chrome.permissions.remove({ origins });
      await request("register-boards");
      toast(
        remove
          ? "Site access removed"
          : capturing
            ? "Auto-capture paused"
            : "Auto-capture enabled. Refresh the job board tab.",
      );
    } catch (error) {
      toast((error as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-3 dark:border-white/10">
      <span className="text-sm font-semibold">{platform}</span>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-slate-500 dark:text-zinc-400">
          {!granted ? "No site access" : capturing ? "Auto-capture on" : "Sync only"}
        </span>
        <button className="btn-secondary" disabled={busy} onClick={() => void change(false)}>
          {capturing ? "Pause auto-capture" : "Enable auto-capture"}
        </button>
        {granted && (
          <button className="btn-ghost" disabled={busy} onClick={() => void change(true)}>
            Remove access
          </button>
        )}
      </div>
    </div>
  );
}
