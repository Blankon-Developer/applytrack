import { applyAutoStatusRule, getInactivityRule, setInactivityRule } from "@/ui/data";
import { useEffect, useState } from "react";
import { useRouter } from "@/ui/navigation";
import { useToast } from "@/ui/components/ui/toaster";
import { AUTO_STATUS_TARGETS, DEFAULT_AUTO_STATUS, STATUS_LABEL, type AutoStatusTarget } from "@/applications/status";

type Rule = Awaited<ReturnType<typeof getInactivityRule>>;

/** The rule's day count as the input shows it; blank means the rule is off. */
const daysText = (rule: Rule) => rule.autoRejectDays?.toString() ?? "";

/** The day count typed by the user: null to turn the rule off, undefined when out of range. */
function parseDays(input: string): number | null | undefined {
  if (input.trim() === "") return null;
  const days = Number(input);
  return Number.isInteger(days) && days >= 1 && days <= 365 ? days : undefined;
}

function applyResultText(data: Awaited<ReturnType<typeof applyAutoStatusRule>>) {
  if (!data.updated) return "No applications met the rule.";
  return `${data.updated} application${data.updated === 1 ? "" : "s"} marked ${STATUS_LABEL[data.target]}.`;
}

function ruleSummary(rule: Rule | null, loadError: boolean) {
  if (loadError) return "Could not load the saved rule. Refresh this page to try again.";
  if (!rule) return "Loading rule...";
  if (!rule.autoRejectDays) return "Rule off. Enter a number of days to enable it.";
  return `Current rule: ${STATUS_LABEL[rule.target]} after ${rule.autoRejectDays} days without a change.`;
}

export function AutoRejectCard() {
  const router = useRouter();
  const { toast } = useToast();
  const [rule, setRule] = useState<Rule | null>(null);
  const [input, setInput] = useState("");
  const [target, setTarget] = useState<AutoStatusTarget>(DEFAULT_AUTO_STATUS);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState<"save" | "apply" | null>(null);
  const [lastApply, setLastApply] = useState<string | null>(null);
  const changed = rule && (input !== daysText(rule) || target !== rule.target);

  useEffect(() => {
    async function load() {
      try {
        const data = await getInactivityRule();
        setRule(data);
        setTarget(data.target);
        setInput(daysText(data));
      } catch {
        setLoadError(true);
      }
    }
    void load();
  }, []);

  async function save() {
    const days = parseDays(input);
    if (days === undefined) {
      toast("Enter 1 to 365 days, or leave the field blank to turn off the rule.", "error");
      return;
    }
    setBusy("save");
    setLastApply(null);
    try {
      const data = await setInactivityRule(days, target);
      setRule(data);
      setInput(daysText(data));
      setTarget(data.target);
      toast(days ? "Automatic status rule saved." : "Automatic status rule turned off.", "success");
      router.refresh();
    } catch {
      toast("Could not save the rule.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function applyNow() {
    setBusy("apply");
    setLastApply(null);
    try {
      const data = await applyAutoStatusRule();
      const result = applyResultText(data);
      setLastApply(result);
      toast(result, "success");
      router.refresh();
    } catch {
      toast("Could not apply the rule.", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="card space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Automatic status for quiet applications
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Set a status for applications that have had no updates for the number of days below. The rule applies to
          applications from Applied through User Interview. It runs when Reminders opens or Glints syncs. Each change is
          recorded in the application history.
        </p>
      </div>
      <p className="text-xs text-slate-500 dark:text-zinc-400">{ruleSummary(rule, loadError)}</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40">
          <label className="label" htmlFor="autoRejectDays">
            Days without change
          </label>
          <input
            id="autoRejectDays"
            type="number"
            min={1}
            max={365}
            inputMode="numeric"
            className="input"
            placeholder="e.g. 30"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            disabled={!rule || busy !== null}
          />
        </div>
        <div className="w-40">
          <label className="label" htmlFor="autoStatusTarget">
            Change status to
          </label>
          <select
            id="autoStatusTarget"
            className="input"
            value={target}
            onChange={(event) => setTarget(event.target.value as AutoStatusTarget)}
            disabled={!rule || busy !== null}
          >
            {AUTO_STATUS_TARGETS.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABEL[status]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-primary" disabled={!rule || busy !== null} onClick={() => void save()}>
            {busy === "save" ? "Saving..." : "Save rule"}
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={busy !== null || !rule?.autoRejectDays || Boolean(changed)}
            onClick={() => void applyNow()}
          >
            {busy === "apply" ? "Applying..." : "Apply now"}
          </button>
        </div>
      </div>
      {changed && (
        <p className="text-xs text-slate-500 dark:text-zinc-400">Save your changes before applying the rule.</p>
      )}
      {lastApply && (
        <p className="text-xs text-slate-500 dark:text-zinc-400" role="status">
          {lastApply}
        </p>
      )}
    </div>
  );
}
