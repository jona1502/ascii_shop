"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";

const inputClass =
  "w-full rounded border border-slate-600 bg-slate-950 px-3 py-2 text-white";

type Mode = "login" | "register" | "request" | "reset";

async function finishLogin() {
  await fetch("/api/cart/merge", { method: "POST" }).catch(() => undefined);
  // Reload the shared layout with the new session and merged cart.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/konto");
}

export function AuthForm({ mode, token }: { mode: Mode; token?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [canResend, setCanResend] = useState(false);
  const reset = mode === "reset";
  const request = mode === "request";
  const login = mode === "login";
  const register = mode === "register";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const callbackURL = "/anmelden?bestaetigt=1";
    setBusy(true);
    setMessage("");
    setCanResend(false);
    try {
      if (login) {
        if (
          (event.nativeEvent as SubmitEvent).submitter?.getAttribute(
            "value",
          ) === "resend"
        ) {
          await authClient.sendVerificationEmail({ email, callbackURL });
          setMessage(
            "Wenn für diese Adresse eine Bestätigung aussteht, erhältst du einen neuen Link.",
          );
        } else {
          const { error } = await authClient.signIn.email({ email, password });
          if (!error) {
            await finishLogin();
          } else if (error.code === "EMAIL_NOT_VERIFIED") {
            setMessage("Bestätige zuerst deine E-Mail-Adresse.");
            setCanResend(true);
          } else {
            setMessage(
              "Die Anmeldung ist fehlgeschlagen. Prüfe deine E-Mail-Adresse und dein Passwort.",
            );
          }
        }
      } else if (register) {
        const { error } = await authClient.signUp.email({
          name: String(form.get("name") ?? "").trim(),
          email,
          password,
          callbackURL,
        });
        setMessage(
          error
            ? "Die Registrierung ist fehlgeschlagen. Prüfe deine Eingaben."
            : "Falls für diese Adresse eine Bestätigung aussteht, erhältst du einen Link per E-Mail.",
        );
      } else if (request) {
        const { error } = await authClient.requestPasswordReset({
          email,
          redirectTo: "/passwort-vergessen",
        });
        setMessage(
          error
            ? "Die Anfrage ist gerade fehlgeschlagen. Versuche es später erneut."
            : "Wenn es ein Konto für diese Adresse gibt, erhältst du einen Link per E-Mail.",
        );
      } else if (token) {
        const { error } = await authClient.resetPassword({
          token,
          newPassword: password,
        });
        if (error)
          setMessage(
            "Das Passwort konnte nicht geändert werden. Fordere gegebenenfalls einen neuen Link an.",
          );
        else router.replace("/anmelden?passwort=1");
      }
    } catch {
      setMessage(
        "Die Anfrage ist gerade fehlgeschlagen. Versuche es später erneut.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      {register && (
        <label className="block space-y-2">
          Name
          <input
            className={inputClass}
            name="name"
            autoComplete="name"
            required
            maxLength={100}
          />
        </label>
      )}
      {!reset && (
        <label className="block space-y-2">
          E-Mail-Adresse
          <input
            className={inputClass}
            name="email"
            type="email"
            autoComplete="email"
            required
          />
        </label>
      )}
      {!request && (
        <label className="block space-y-2">
          {reset ? "Neues Passwort" : "Passwort"}
          <input
            className={inputClass}
            name="password"
            type="password"
            autoComplete={login ? "current-password" : "new-password"}
            minLength={login ? undefined : 8}
            maxLength={128}
            required
          />
        </label>
      )}
      <button
        className="rounded bg-cyan-300 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50"
        disabled={busy}
      >
        {login
          ? "Anmelden"
          : register
            ? "Registrieren"
            : request
              ? "Link anfordern"
              : "Passwort speichern"}
      </button>
      {canResend && (
        <button
          className="block underline"
          name="intent"
          value="resend"
          formNoValidate
          disabled={busy}
        >
          Bestätigungslink erneut senden
        </button>
      )}
      {message && <p role="status">{message}</p>}
      {login && (
        <Link className="block underline" href="/passwort-vergessen">
          Passwort vergessen?
        </Link>
      )}
    </form>
  );
}
