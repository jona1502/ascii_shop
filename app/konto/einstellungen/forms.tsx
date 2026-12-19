"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";

import { Toast } from "@/components/toast";

type Feedback = { message: string; error: boolean };

function feedback(error: unknown, failure: string, success: string): Feedback {
  return error
    ? { message: failure, error: true }
    : { message: success, error: false };
}

function SettingsForm({
  title,
  button,
  onSave,
  destructive = false,
  children,
}: {
  title: string;
  button: string;
  onSave: (data: FormData) => Promise<Feedback>;
  destructive?: boolean;
  children: ReactNode;
}) {
  const [result, setResult] = useState<Feedback>();
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setResult(undefined);
    setPending(true);
    try {
      setResult(await onSave(data));
    } catch {
      setResult({
        message: "Die Anfrage ist gerade fehlgeschlagen.",
        error: true,
      });
    } finally {
      for (const field of form.querySelectorAll<HTMLInputElement>(
        'input[type="password"]',
      ))
        field.value = "";
      setPending(false);
    }
  }

  return (
    <form className="space-y-4 border-t border-line py-6" onSubmit={submit}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
      {result?.error && (
        <p role="alert" className="text-sm text-danger">
          {result.message}
        </p>
      )}
      <button
        className={
          destructive
            ? "min-h-11 font-medium text-danger hover:underline disabled:text-ink-faint"
            : "btn-secondary"
        }
        disabled={pending}
      >
        {button}
      </button>
      <Toast message={result && !result.error ? result.message : ""} />
    </form>
  );
}

export function AccountForms({ name, email }: { name: string; email: string }) {
  return (
    <div>
      <SettingsForm
        title="Profil"
        button="Name speichern"
        onSave={async (form) => {
          const { error } = await authClient.updateUser({
            name: String(form.get("name")).trim(),
          });
          return feedback(
            error,
            "Der Name konnte nicht gespeichert werden.",
            "Der Name wurde gespeichert.",
          );
        }}
      >
        <label className="form-label space-y-2">
          Anzeigename
          <input
            className="field"
            name="name"
            autoComplete="name"
            defaultValue={name}
            maxLength={100}
            required
          />
        </label>
      </SettingsForm>
      <SettingsForm
        title="E-Mail-Adresse ändern"
        button="Änderung anfordern"
        onSave={async (form) => {
          const { error } = await authClient.changeEmail({
            newEmail: String(form.get("email")).trim(),
            callbackURL: "/konto/einstellungen",
          });
          return feedback(
            error,
            "Die Änderung konnte nicht angefordert werden.",
            "Prüfe zuerst dein bisheriges Postfach und bestätige anschließend deine neue Adresse.",
          );
        }}
      >
        <p className="break-all text-sm text-ink-mute">
          Aktuelle Adresse {email}
        </p>
        <label className="form-label space-y-2">
          Neue E-Mail-Adresse
          <input
            className="field"
            name="email"
            type="email"
            autoComplete="email"
            required
          />
        </label>
      </SettingsForm>
      <SettingsForm
        title="Passwort ändern"
        button="Passwort speichern"
        onSave={async (form) => {
          const { error } = await authClient.changePassword({
            currentPassword: String(form.get("current")),
            newPassword: String(form.get("next")),
            revokeOtherSessions: true,
          });
          return feedback(
            error,
            "Das Passwort konnte nicht geändert werden.",
            "Das Passwort wurde gespeichert.",
          );
        }}
      >
        <label className="form-label space-y-2">
          Aktuelles Passwort
          <input
            className="field"
            name="current"
            type="password"
            autoComplete="current-password"
            maxLength={128}
            required
          />
        </label>
        <label className="form-label space-y-2">
          Neues Passwort
          <input
            className="field"
            name="next"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
          />
        </label>
      </SettingsForm>
      <SettingsForm
        title="Konto löschen"
        button="Konto löschen"
        destructive
        onSave={async (form) => {
          const { error } = await authClient.deleteUser({
            password: String(form.get("password")),
            callbackURL: "/",
          });
          return feedback(
            error,
            "Die Löschung konnte nicht angefordert werden.",
            "Bestätige die Löschung über den Link in deinem Postfach.",
          );
        }}
      >
        <p className="text-sm text-ink-mute">
          Mit der Kontolöschung verlierst du den Zugriff auf deine
          Bestellübersicht.
        </p>
        <label className="form-label space-y-2">
          Aktuelles Passwort
          <input
            className="field"
            name="password"
            type="password"
            autoComplete="current-password"
            maxLength={128}
            required
          />
        </label>
      </SettingsForm>
    </div>
  );
}
