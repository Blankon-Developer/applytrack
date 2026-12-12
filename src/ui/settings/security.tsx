import { useState } from "react";
import { useToast } from "@/ui/components/ui/toaster";
import { normalizeCode, recoveryCode } from "../../vault/crypto.ts";
import { request } from "../data.ts";
import { Form, Panel, Password, matching } from "./form-parts.tsx";

export function Security() {
  const { toast } = useToast();
  const [mode, setMode] = useState("");
  const [code, setCode] = useState("");
  function choose(next: string) {
    const selected = mode === next ? "" : next;
    setMode(selected);
    setCode(selected === "recovery" ? recoveryCode() : "");
  }
  return (
    <Panel title="Password and recovery">
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary" onClick={() => choose("password")}>
          Change password
        </button>
        <button className="btn-secondary" onClick={() => choose("recovery")}>
          Replace recovery code
        </button>
      </div>
      {mode && (
        <Form
          key={mode}
          title="Save changes"
          onSubmit={async (fields) => {
            const currentPassword = fields.get("currentPassword");
            if (mode === "password") {
              await request("change-password", { currentPassword, password: matching(fields, "password") });
              toast("Password changed");
            } else {
              await request("rotate-code", { currentPassword, code: normalizeCode(code) });
              toast("Recovery code replaced");
            }
            choose("");
          }}
        >
          <Password name="currentPassword" label="Current password" />
          {mode === "password" ? (
            <>
              <Password name="password" label="New password (8+ characters)" minLength={8} />
              <Password name="confirmation" label="Confirm password" minLength={8} />
            </>
          ) : (
            <>
              <p className="text-sm">Keep this recovery code somewhere separate from your Chrome profile.</p>
              <code className="block break-all rounded-xl bg-slate-100 p-3 dark:bg-white/10">{code}</code>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  void navigator.clipboard.writeText(code).then(
                    () => toast("Code copied"),
                    () => toast("Could not copy recovery code", "error"),
                  );
                }}
              >
                Copy recovery code
              </button>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" required /> I have saved my recovery code.
              </label>
            </>
          )}
        </Form>
      )}
    </Panel>
  );
}
