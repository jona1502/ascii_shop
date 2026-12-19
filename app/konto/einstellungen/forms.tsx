"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";

const inputClass =
  "w-full rounded border border-slate-600 bg-slate-950 px-3 py-2 text-white";

function SettingsForm({
  title,
  button,
  onSave,
  children,
}: {
  title: string;
  button: string;
  onSave: (data: FormData) => Promise<string>;
  children: ReactNode;
}) {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setMessage("");
    setPending(true);
    try {
      setMessage(await onSave(data));
    } catch {
      setMessage("Die Anfrage ist gerade fehlgeschlagen.");
    } finally {
      for (const field of form.querySelectorAll<HTMLInputElement>(
        'input[type="password"]',
      ))
        field.value = "";
      setPending(false);
    }
  }

  return (
    <form
      className="space-y-4 rounded border border-slate-700 p-5"
      onSubmit={submit}
    >
      <h2 className="text-xl font-semibold">{title}</h2>
      {children}
      <button
        className="rounded border border-slate-500 px-4 py-2 disabled:opacity-50"
        disabled={pending}
      >
        {button}
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}

export function AccountForms({ name, email }: { name: string; email: string }) {
  return (
    <div className="space-y-5">
      <SettingsForm
        title="Name"
        button="Name speichern"
        onSave={async (form) => {
          const { error } = await authClient.updateUser({
            name: String(form.get("name")).trim(),
          });
          return error
            ? "Der Name konnte nicht gespeichert werden."
            : "Der Name wurde gespeichert.";
        }}
      >
        <label className="block space-y-2">
          Anzeigename
          <input
            className={inputClass}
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
          return error
            ? "Die Änderung konnte nicht angefordert werden."
            : "Prüfe zuerst dein bisheriges Postfach und bestätige anschließend deine neue Adresse.";
        }}
      >
        <p>Aktuelle Adresse – {email}</p>
        <label className="block space-y-2">
          Neue E-Mail-Adresse
          <input
            className={inputClass}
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
          return error
            ? "Das Passwort konnte nicht geändert werden."
            : "Das Passwort wurde gespeichert.";
        }}
      >
        <label className="block space-y-2">
          Aktuelles Passwort
          <input
            className={inputClass}
            name="current"
            type="password"
            autoComplete="current-password"
            maxLength={128}
            required
          />
        </label>
        <label className="block space-y-2">
          Neues Passwort
          <input
            className={inputClass}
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
        button="Löschung anfordern"
        onSave={async (form) => {
          const { error } = await authClient.deleteUser({
            password: String(form.get("password")),
            callbackURL: "/",
          });
          return error
            ? "Die Löschung konnte nicht angefordert werden."
            : "Bestätige die Löschung über den Link in deinem Postfach.";
        }}
      >
        <p>
          Mit der Kontolöschung verlierst du den Zugriff auf deine
          Bestellübersicht.
        </p>
        <label className="block space-y-2">
          Aktuelles Passwort
          <input
            className={inputClass}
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
