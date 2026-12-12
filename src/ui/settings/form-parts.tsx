import { useState } from "react";
import type { ReactNode } from "react";

/** Building blocks shared by the settings panels. */

export function Panel({ title, children, wide = false }: { title: string; children: ReactNode; wide?: boolean }) {
  return (
    <section className={"card space-y-4 p-5" + (wide ? " lg:col-span-2" : "")}>
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export function Password({
  name,
  label,
  optional = false,
  minLength,
}: {
  name: string;
  label: string;
  optional?: boolean;
  minLength?: number;
}) {
  const [visible, setVisible] = useState(false);
  const id = `password-${name}`;
  return (
    <div className="password-group">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <span className="password-field">
        <input
          id={id}
          className="input"
          name={name}
          type={visible ? "text" : "password"}
          required={!optional}
          minLength={minLength}
          maxLength={256}
          autoComplete={minLength ? "new-password" : "current-password"}
        />
        <button
          type="button"
          className="password-toggle"
          aria-controls={id}
          aria-pressed={visible}
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          onClick={() => setVisible(!visible)}
        >
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
            {visible ? <path d="m3 3 18 18" /> : <circle cx="12" cy="12" r="3" />}
          </svg>
        </button>
      </span>
    </div>
  );
}

export function matching(fields: FormData, name: string) {
  const value = fields.get(name);
  if (value !== fields.get("confirmation")) throw new Error("The passwords do not match.");
  return value;
}

export function Form({
  children,
  title,
  onSubmit,
  danger = false,
  disabled = false,
}: {
  children: ReactNode;
  title: string;
  onSubmit: (fields: FormData) => Promise<unknown>;
  danger?: boolean;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        setBusy(true);
        setError("");
        try {
          await onSubmit(fields);
        } catch (failure) {
          setError((failure as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {children}
      {error && (
        <p className="text-sm text-rose-600 dark:text-rose-300" role="alert">
          {error}
        </p>
      )}
      <button className={danger ? "btn-danger" : "btn-primary"} disabled={busy || disabled} type="submit">
        {busy ? "Working…" : title}
      </button>
    </form>
  );
}

export function downloadFile(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
