"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { finishLogin } from "@/app/sign-in/auth-form";

export async function postCode(body: object) {
  const response = await fetch("/api/two-factor/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data: { error?: string; backupCodes?: string[] } = await response
    .json()
    .catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "The request failed.");
  return data;
}

export function CodeForm({
  next,
  signingIn,
}: {
  next: string;
  /** True right after the password, when there is no session yet. */
  signingIn: boolean;
}) {
  const [backup, setBackup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "");
    setBusy(true);
    setError("");
    try {
      await postCode({ code, method: backup ? "backup" : "totp" });
      if (signingIn) await finishLogin(next);
      else window.location.assign(next);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Failed.");
      setBusy(false);
    }
  }

  return (
    <form className="space-y-6" method="post" onSubmit={submit}>
      <label className="form-label space-y-2">
        {backup ? "Backup code" : "6-digit code"}
        <input
          key={backup ? "backup" : "totp"}
          className="field font-mono"
          name="code"
          inputMode={backup ? "text" : "numeric"}
          autoComplete={backup ? "off" : "one-time-code"}
          autoCapitalize="off"
          spellCheck={false}
          maxLength={16}
          autoFocus
          required
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button className="btn w-full" disabled={busy}>
        Confirm
      </button>
      <button
        type="button"
        className="block text-sm hover:underline"
        onClick={() => {
          setBackup(!backup);
          setError("");
        }}
      >
        {backup ? "Use the authenticator app" : "Use a backup code"}
      </button>
      {signingIn && (
        <Link className="block text-sm" href="/sign-in">
          Back to sign in
        </Link>
      )}
    </form>
  );
}
