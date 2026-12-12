import { saveReminder, statuses } from "../applications/model.mjs";

const eligible = ["APPLIED", "HR_SCREENING", "INTERVIEW", "TECHNICAL_TEST", "USER_INTERVIEW"];
const targets = ["NO_INFO", "REJECTED", "WITHDRAWN"];
const day = 86_400_000;
const lastChange = (app) => Date.parse(app.lastStatusChangeAt ?? app.history.at(-1)?.changedAt ?? app.appliedAt);

export function scanReminders(data, now = new Date()) {
  const cutoff = now.getTime() - 14 * day;
  const pending = new Set(data.reminders.filter(({ done }) => !done).map(({ applicationId }) => applicationId));
  let created = 0;
  for (const application of data.applications) {
    if (
      application.archived ||
      ["SAVED", "CLICKED_APPLY", "ACCEPTED", "REJECTED", "WITHDRAWN"].includes(application.status) ||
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

export function rule(settings) {
  return { autoRejectDays: settings.autoRejectDays ?? null, target: settings.autoStatusTarget ?? "NO_INFO" };
}

export function setRule(settings, { days, target }) {
  if (
    !(days === null || (Number.isInteger(days) && days >= 1 && days <= 365)) ||
    (target !== undefined && !targets.includes(target))
  )
    throw new Error("Choose a valid inactivity rule.");
  settings.autoRejectDays = days;
  if (target) settings.autoStatusTarget = target;
  return rule(settings);
}

export function applyRule(data, now = new Date()) {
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
