"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";

import { Toast } from "@/components/toast";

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
  const [failure, setFailure] = useState("");
  const [canResend, setCanResend] = useState(false);
  const reset = mode === "reset";
  const request = mode === "request";
  const login = mode === "login";
  const register = mode === "register";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const form = new FormData(event.currentTarget, submitter);
    if (form.get("intent") === "resend") {
      const field = event.currentTarget.elements.namedItem("email");
      if (field instanceof HTMLInputElement && !field.reportValidity()) return;
    }
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const callbackURL = "/anmelden?bestaetigt=1";
    setBusy(true);
    setMessage("");
    setFailure("");
    setCanResend(false);
    try {
      if (login) {
        if (form.get("intent") === "resend") {
          const { error } = await authClient.sendVerificationEmail({
            email,
            callbackURL,
          });
          if (error?.status === 429) {
            setFailure("Bitte warte, bevor du es erneut versuchst.");
            setCanResend(true);
            return;
          }
          setMessage(
            "Wenn für diese Adresse eine Bestätigung aussteht, erhältst du einen neuen Link.",
          );
        } else {
          const { error } = await authClient.signIn.email({ email, password });
          if (!error) {
            await finishLogin();
          } else if (error.code === "EMAIL_NOT_VERIFIED") {
            setFailure("Bestätige zuerst deine E-Mail-Adresse.");
            setCanResend(true);
          } else {
            setFailure(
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
        if (error)
          setFailure(
            "Die Registrierung ist fehlgeschlagen. Prüfe deine Eingaben.",
          );
        else
          setMessage(
            "Falls für diese Adresse eine Bestätigung aussteht, erhältst du einen Link per E-Mail.",
          );
      } else if (request) {
        const { error } = await authClient.requestPasswordReset({
          email,
          redirectTo: "/passwort-vergessen",
        });
        if (error)
          setFailure(
            "Die Anfrage ist gerade fehlgeschlagen. Versuche es später erneut.",
          );
        else
          setMessage(
            "Wenn es ein Konto für diese Adresse gibt, erhältst du einen Link per E-Mail.",
          );
      } else if (token) {
        const { error } = await authClient.resetPassword({
          token,
          newPassword: password,
        });
        if (error)
          setFailure(
            "Das Passwort konnte nicht geändert werden. Fordere gegebenenfalls einen neuen Link an.",
          );
        else router.replace("/anmelden?passwort=1");
      }
    } catch {
      setFailure(
        "Die Anfrage ist gerade fehlgeschlagen. Versuche es später erneut.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-6" onSubmit={submit}>
      {register && (
        <label className="form-label space-y-2">
          Name
          <input
            className="field"
            name="name"
            autoComplete="name"
            required
            maxLength={100}
          />
        </label>
      )}
      {!reset && (
        <label className="form-label space-y-2">
          E-Mail-Adresse
          <input
            className="field"
            name="email"
            type="email"
            autoComplete="email"
            required
          />
        </label>
      )}
      {!request && (
        <label className="form-label space-y-2">
          {reset ? "Neues Passwort" : "Passwort"}
          <input
            className="field"
            name="password"
            type="password"
            autoComplete={login ? "current-password" : "new-password"}
            minLength={login ? undefined : 8}
            maxLength={128}
            required
          />
        </label>
      )}
      {failure && (
        <p role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}
      <button className="btn w-full" disabled={busy}>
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
          className="block text-sm disabled:text-ink-faint hover:underline"
          name="intent"
          value="resend"
          formNoValidate
          disabled={busy}
        >
          Bestätigungslink erneut senden
        </button>
      )}
      <Toast message={message} />
      {login && (
        <Link className="block text-sm" href="/passwort-vergessen">
          Passwort vergessen?
        </Link>
      )}
    </form>
  );
}
