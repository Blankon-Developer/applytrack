import { saveReminder, statuses } from "../applications/model.ts";
import { AUTO_STATUS_TARGETS, type ApplicationStatus, type AutoStatusTarget } from "../applications/status.ts";
import type { ApplicationRecord, Settings, VaultData } from "../applications/types.ts";

// Statuses the inactivity rule may change: still waiting on the employer.
const eligible: ApplicationStatus[] = ["APPLIED", "HR_SCREENING", "INTERVIEW", "TECHNICAL_TEST", "USER_INTERVIEW"];
const day = 86_400_000;
const lastChange = (app: ApplicationRecord) =>
  Date.parse(app.lastStatusChangeAt ?? app.history.at(-1)?.changedAt ?? app.appliedAt);

// Adds a follow-up reminder for each open application without a status change for 14 days, unless one is
// pending or was resolved since the last change.
export function scanReminders(data: VaultData, now = new Date()) {
  const cutoff = now.getTime() - 14 * day;
  const pending = new Set(data.reminders.filter(({ done }) => !done).map(({ applicationId }) => applicationId));
  let created = 0;
  for (const application of data.applications) {
    if (
      application.archived ||
      (["SAVED", "CLICKED_APPLY", "ACCEPTED", "REJECTED", "WITHDRAWN"] as ApplicationStatus[]).includes(
        application.status,
      ) ||
      lastChange(application) >= cutoff ||
      pending.has(application.id)
    )
      continue;
    const resolved = data.reminders.some(
      (item) =>
        item.applicationId === application.id &&
        item.done &&
        Date.parse(item.resolvedAt ?? item.dueAt) >= Math.max(lastChange(application), cutoff),
    );
    if (resolved) continue;
    saveReminder(data, {
      applicationId: application.id,
      dueAt: now.toISOString(),
      type: "FOLLOW_UP",
      message: (
        "No update from " +
        application.companyName +
        " for " +
        application.jobTitle +
        " in 14+ days. Consider following up with the recruiter."
      ).slice(0, 500),
    });
    created++;
  }
  return { created };
}

export function rule(settings: Settings): { autoRejectDays: number | null; target: AutoStatusTarget } {
  return { autoRejectDays: settings.autoRejectDays ?? null, target: settings.autoStatusTarget ?? "NO_INFO" };
}

export function setRule(settings: Settings, { days, target }: { days?: unknown; target?: unknown }) {
  if (
    !(days === null || (typeof days === "number" && Number.isInteger(days) && days >= 1 && days <= 365)) ||
    (target !== undefined && !AUTO_STATUS_TARGETS.includes(target as AutoStatusTarget))
  )
    throw new Error("Choose a valid inactivity rule.");
  settings.autoRejectDays = days;
  if (target) settings.autoStatusTarget = target as AutoStatusTarget;
  return rule(settings);
}

// Moves applications without a status change for the rule's number of days to the rule's status.
export function applyRule(data: VaultData, now = new Date()) {
  const { autoRejectDays: days, target } = rule(data.settings);
  if (!days) return { days, target, updated: 0 };
  const cutoff = now.getTime() - days * day;
  const date = now.toISOString();
  let updated = 0;
  for (const app of data.applications) {
    if (app.archived || !eligible.includes(app.status) || lastChange(app) >= cutoff) continue;
    app.history.push({
      id: crypto.randomUUID(),
      oldStatus: app.status,
      newStatus: target,
      changedAt: date,
      note: "Automatic status rule: marked " + statuses[target] + " after " + days + " days without a status change.",
    });
    app.status = target;
    app.lastStatusChangeAt = date;
    app.updatedAt = date;
    updated++;
  }
  return { days, target, updated };
}
