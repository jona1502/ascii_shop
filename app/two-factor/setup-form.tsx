"use client";

import { useState, type FormEvent } from "react";
import { Toast } from "@/components/toast";
import { postCode } from "./code-form";

type Secret = { uri: string; secret: string; qr: string };

export function SetupForm({ next }: { next: string }) {
  const [secret, setSecret] = useState<Secret | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(
      new FormData(event.currentTarget).get("password") ?? "",
    );
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/two-factor/enable", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "The request failed.");
      setSecret(data);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "");
    setBusy(true);
    setError("");
    try {
      const data = await postCode({ code });
      setBackupCodes(data.backupCodes ?? []);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText((backupCodes ?? []).join("\n"));
      setNotice("Backup codes copied.");
    } catch {
      setNotice("Copying failed. Select the codes and copy them by hand.");
    }
  }

  const failure = error && (
    <p role="alert" className="text-sm text-danger">
      {error}
    </p>
  );

  if (backupCodes) {
    return (
      <div className="space-y-6">
        <h2 className="text-lg font-semibold">Save your backup codes</h2>
        <p className="text-sm text-ink-mute">
          Each code works once when you do not have your phone. They are not
          shown again.
        </p>
        <ul className="grid grid-cols-2 gap-2 rounded-md bg-surface p-4 font-mono text-sm">
          {backupCodes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <button type="button" className="btn-secondary w-full" onClick={copy}>
          Copy codes
        </button>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={saved}
            onChange={(event) => setSaved(event.target.checked)}
          />
          I have saved the backup codes
        </label>
        <button
          type="button"
          className="btn w-full"
          disabled={!saved}
          onClick={() => window.location.assign(next)}
        >
          Continue
        </button>
        <Toast message={notice} />
      </div>
    );
  }

  if (!secret) {
    return (
      <form className="space-y-6" method="post" onSubmit={start}>
        <p className="text-sm text-ink-mute">
          You need an authenticator app, for example Aegis, 2FAS, Google
          Authenticator or a password manager. Enter your password to begin.
        </p>
        <label className="form-label space-y-2">
          Password
          <input
            className="field"
            name="password"
            type="password"
            autoComplete="current-password"
            maxLength={128}
            required
          />
        </label>
        {failure}
        <button className="btn w-full" disabled={busy}>
          Start setup
        </button>
      </form>
    );
  }

  return (
    <form className="space-y-6" method="post" onSubmit={confirm}>
      <p className="text-sm text-ink-mute">
        Scan the code with your app, then enter the 6-digit code it shows.
      </p>
      {/* A data URL drawn by the server: nothing to optimise or fetch. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={secret.qr}
        alt="QR code for your authenticator app"
        width={200}
        height={200}
        className="mx-auto"
      />
      <div className="space-y-1 text-sm">
        <p className="text-ink-mute">No camera? Enter this key by hand:</p>
        <p className="break-all font-mono">
          {secret.secret.match(/.{1,4}/g)?.join(" ")}
        </p>
        <a className="underline" href={secret.uri}>
          Open in authenticator app
        </a>
      </div>
      <label className="form-label space-y-2">
        6-digit code
        <input
          className="field font-mono"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={8}
          required
        />
      </label>
      {failure}
      <button className="btn w-full" disabled={busy}>
        Confirm
      </button>
    </form>
  );
}
