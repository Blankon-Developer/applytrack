import { getApplication, saveApplication } from "@/ui/data";
import type { ApplicationStatus } from "@/applications/status";
import { useRouter } from "@/ui/navigation";
import { useState } from "react";
import type { Application } from "@/applications/types";
import { EMPLOYMENT_TYPES, PLATFORMS, STATUS_LABEL } from "@/applications/status";
import { useToast } from "@/ui/components/ui/toaster";

type Props = { mode: "create"; application?: undefined } | { mode: "edit"; application: Application };

function toDateInput(d: Date | string | null | undefined) {
  const date = d ? (typeof d === "string" ? new Date(d) : d) : new Date();
  // Local date (avoids UTC shifting the day backwards in UTC+ timezones)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function valueOr<K extends keyof Application>(application: Application | undefined, key: K, fallback: string) {
  return application?.[key] ?? fallback;
}

/** Field values for the form: the application's when editing, defaults when adding. */
function initialValues(application: Application | undefined) {
  return {
    jobTitle: valueOr(application, "jobTitle", ""),
    companyName: valueOr(application, "companyName", ""),
    platform: valueOr(application, "platform", "JobStreet"),
    location: valueOr(application, "location", ""),
    employmentType: valueOr(application, "employmentType", ""),
    salary: valueOr(application, "salary", ""),
    // An unknown date stays empty rather than showing today.
    appliedAt:
      application && "appliedAtUnknown" in application && application.appliedAtUnknown === true
        ? ""
        : toDateInput(application?.appliedAt),
    status: valueOr(application, "status", "APPLIED"),
    jobUrl: valueOr(application, "jobUrl", ""),
    notes: valueOr(application, "notes", ""),
  };
}

export function ApplicationForm({ mode, application }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const initial = initialValues(application);
  const initialAppliedDate = initial.appliedAt;
  // Keep a value from a board that is not in the fixed list selectable.
  const customEmploymentType = EMPLOYMENT_TYPES.some((type) => type === initial.employmentType)
    ? ""
    : initial.employmentType;

  const submitLabel = mode === "create" ? "Add Application" : "Save changes";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);

    const fd = new FormData(e.currentTarget);
    const appliedDate = fd.get("appliedAt") as string;
    const payload = {
      jobTitle: fd.get("jobTitle") as string,
      companyName: fd.get("companyName") as string,
      platform: fd.get("platform") as string,
      location: fd.get("location") as string,
      jobUrl: fd.get("jobUrl") as string,
      employmentType: fd.get("employmentType") as string,
      salary: fd.get("salary") as string,
      appliedAt: mode === "edit" && appliedDate === initialAppliedDate ? undefined : appliedDate || undefined,
      status: (fd.get("status") || undefined) as ApplicationStatus | undefined,
      notes: fd.get("notes") as string,
    };

    try {
      const result = await saveApplication(payload, application?.id);
      if (result.duplicate) {
        const existing = await getApplication(result.duplicate);
        toast(
          existing
            ? `Duplicate: you already applied to this job (${existing.companyName}).`
            : "This job is already tracked.",
          "error",
        );
        return;
      }
      toast(mode === "create" ? "Application added" : "Application updated");
      router.push(`/applications/${result.id}`);
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Failed to save application", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card space-y-4 p-5 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Job title *">
          <input
            name="jobTitle"
            className="input"
            defaultValue={initial.jobTitle}
            placeholder="Data Analyst"
            required
          />
        </Field>
        <Field label="Company *">
          <input
            name="companyName"
            className="input"
            defaultValue={initial.companyName}
            placeholder="PT ABC Corp"
            required
          />
        </Field>
        <Field label="Platform *">
          <select name="platform" className="input" defaultValue={initial.platform}>
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Location">
          <input name="location" className="input" defaultValue={initial.location} placeholder="Jakarta" />
        </Field>
        <Field label="Employment type">
          <select name="employmentType" className="input" defaultValue={initial.employmentType}>
            <option value="">—</option>
            {customEmploymentType && <option value={customEmploymentType}>{customEmploymentType}</option>}
            {EMPLOYMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Salary (optional)">
          <input name="salary" className="input" defaultValue={initial.salary} placeholder="IDR 10-15M / month" />
        </Field>
        <Field label="Applied date">
          <input type="date" name="appliedAt" className="input" defaultValue={initialAppliedDate} />
        </Field>
        <Field label="Status">
          <select name="status" className="input" defaultValue={initial.status} disabled={mode === "edit"}>
            {Object.entries(STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {mode === "edit" && (
            <p className="mt-1 text-xs text-slate-400 dark:text-zinc-500">
              Change status from the application detail page to keep history.
            </p>
          )}
        </Field>
      </div>

      <Field label="Job URL">
        <input
          name="jobUrl"
          className="input"
          defaultValue={initial.jobUrl}
          placeholder="https://www.jobstreet.co.id/job/..."
        />
      </Field>

      <Field label="Notes">
        <textarea
          name="notes"
          className="input min-h-[96px] resize-y"
          defaultValue={initial.notes}
          placeholder="Recruiter contact, referral, next steps…"
        />
      </Field>

      <div className="flex justify-end gap-2 pt-2">
        <button type="button" className="btn-secondary" onClick={() => router.back()} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
      {error && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
}
