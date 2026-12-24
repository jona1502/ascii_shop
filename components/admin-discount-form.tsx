"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { codeLimits } from "@/lib/discount-code-rules";
import { adminApi } from "./admin-api";

const empty = {
  code: "",
  percent: "",
  expiresOn: "",
  maxRedemptions: "",
  firstOrderOnly: false,
};

export function DiscountForm() {
  const router = useRouter();
  const [values, setValues] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [created, setCreated] = useState("");
  // Repeats of one submit share it, so that Stripe creates the code once.
  const requestId = useRef<string>(null);

  function set<K extends keyof typeof empty>(key: K, value: (typeof empty)[K]) {
    requestId.current = null;
    setValues((current) => ({ ...current, [key]: value }));
    setCreated("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFields({});
    setFailure("");
    setCreated("");
    requestId.current ??= crypto.randomUUID();
    const result = await adminApi<{ code: string }>(
      "POST",
      "/api/admin/discounts",
      { ...values, requestId: requestId.current },
    );
    setBusy(false);
    if (result.ok) {
      requestId.current = null;
      setValues(empty);
      setCreated(result.data.code);
      router.refresh();
      return;
    }
    // Without an answer the outcome is unknown: keep the id for the retry.
    if (result.fields) requestId.current = null;
    setFields(result.fields ?? {});
    setFailure(result.error);
  }

  const input = (
    name: "code" | "percent" | "expiresOn" | "maxRedemptions",
    label: string,
    hint: string,
    props: React.InputHTMLAttributes<HTMLInputElement>,
  ) => (
    <div className="space-y-1">
      <label htmlFor={name} className="form-label">
        {label}
      </label>
      <input
        id={name}
        name={name}
        className="field"
        value={values[name]}
        onChange={(event) => set(name, event.target.value)}
        aria-invalid={fields[name] ? true : undefined}
        aria-describedby={`${name}-hint${fields[name] ? ` ${name}-error` : ""}`}
        {...props}
      />
      <p id={`${name}-hint`} className="text-sm text-ink-mute">
        {hint}
      </p>
      {fields[name] && (
        <p id={`${name}-error`} role="alert" className="text-sm text-danger">
          {fields[name]}
        </p>
      )}
    </div>
  );

  return (
    <form className="max-w-2xl space-y-4" onSubmit={submit} noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        {input("code", "Code", "Letters, digits and hyphens.", {
          maxLength: codeLimits.max,
          autoCapitalize: "characters",
          autoComplete: "off",
          spellCheck: false,
          onChange: (event) => set("code", event.target.value.toUpperCase()),
        })}
        {input("percent", "Percent off", "1 to 100.", {
          inputMode: "numeric",
        })}
        {input("expiresOn", "Expires (optional)", "Valid through this day, Berlin time.", {
          type: "date",
        })}
        {input("maxRedemptions", "Maximum redemptions (optional)", "Over all customers.", {
          inputMode: "numeric",
        })}
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={values.firstOrderOnly}
          onChange={(event) => set("firstOrderOnly", event.target.checked)}
          aria-describedby="firstOrderOnly-hint"
          className="mt-1 size-4 shrink-0 accent-action"
        />
        <span>
          <span className="form-label">First order only</span>
          <span id="firstOrderOnly-hint" className="text-ink-mute">
            Customers enter it in the cart, signed in with a confirmed email
            address and without an earlier order. It does not work on the
            payment page. A new account with another address can use it again.
          </span>
        </span>
      </label>
      {failure && Object.keys(fields).length === 0 && (
        <p role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}
      <p role="status" className="text-sm text-success empty:hidden">
        {created && `Code ${created} created.`}
      </p>
      <button type="submit" className="btn" disabled={busy}>
        {busy ? "Creating…" : "Create code"}
      </button>
    </form>
  );
}
