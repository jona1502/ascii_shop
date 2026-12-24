"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { authFailure } from "@/lib/auth-failure";
import { safeReturnPath } from "@/lib/return-path";

import { PasswordField } from "@/components/password-field";
import { StatusMessage } from "@/components/status-message";

type Mode = "login" | "register" | "request" | "reset";

async function finishLogin(next?: string) {
  await fetch("/api/cart/merge", { method: "POST" }).catch(() => undefined);
  // Reload the shared layout with the new session and merged cart.
  window.location.assign(safeReturnPath(next));
}

export function AuthForm({
  mode,
  token,
  next,
  support,
  notice = "",
  error = "",
}: {
  mode: Mode;
  token?: string;
  /** Path to return to after sign-in. */
  next?: string;
  /** Contact address shown to suspended accounts. */
  support?: string;
  /** Feedback brought along from the page that led here. */
  notice?: string;
  error?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(notice);
  const [failure, setFailure] = useState(error);
  const [canResend, setCanResend] = useState(false);
  const reset = mode === "reset";
  const request = mode === "request";
  const login = mode === "login";
  const register = mode === "register";
  // Read out again when the focus returns to a field.
  const described = failure ? "auth-error" : undefined;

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
    const callbackURL = "/sign-in?verified=1";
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
            setFailure(authFailure(error, ""));
            setCanResend(true);
            return;
          }
          setMessage(
            "If a confirmation is pending for this address, you'll receive a new link.",
          );
        } else {
          const { error } = await authClient.signIn.email({ email, password });
          if (!error) {
            await finishLogin(next);
          } else if (error.code === "EMAIL_NOT_VERIFIED") {
            setFailure("Confirm your email address first.");
            setCanResend(true);
          } else {
            setFailure(
              authFailure(
                error,
                "Sign-in failed. Check your email address and password.",
                support,
              ),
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
          setFailure(authFailure(error, "Sign-up failed. Check your details."));
        else
          setMessage(
            "If a confirmation is pending for this address, you'll receive a link by email.",
          );
      } else if (request) {
        const { error } = await authClient.requestPasswordReset({
          email,
          redirectTo: "/forgot-password",
        });
        if (error)
          setFailure(
            authFailure(error, "The request failed. Please try again later."),
          );
        else
          setMessage(
            "If an account exists for this address, you'll receive a link by email.",
          );
      } else if (token) {
        const { error } = await authClient.resetPassword({
          token,
          newPassword: password,
        });
        if (error)
          setFailure(
            authFailure(
              error,
              "Your password could not be changed. Request a new link if needed.",
            ),
          );
        else router.replace("/sign-in?password=1");
      }
    } catch {
      setFailure(
        "The request failed. Please try again later.",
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
          Email address
          <input
            className="field"
            name="email"
            type="email"
            autoComplete="email"
            aria-describedby={described}
            required
          />
        </label>
      )}
      {!request && (
        <PasswordField
          label={reset ? "New password" : "Password"}
          name="password"
          aria-describedby={described}
          autoComplete={login ? "current-password" : "new-password"}
          minLength={login ? undefined : 8}
          maxLength={128}
          required
        />
      )}
      {register && (
        <p className="text-sm text-ink-mute">
          How we handle your data:{" "}
          <Link
            href="/privacy"
            className="inline-block min-h-6 text-ink underline underline-offset-4"
          >
            Privacy Policy
          </Link>
        </p>
      )}
      <button className="btn w-full" disabled={busy}>
        {login
          ? "Sign in"
          : register
            ? "Sign up"
            : request
              ? "Request link"
              : "Save password"}
      </button>
      {failure && (
        <p id="auth-error" role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}
      <StatusMessage>{message}</StatusMessage>
      {canResend && (
        <button
          className="block min-h-11 text-sm disabled:text-ink-faint hover:underline"
          name="intent"
          value="resend"
          formNoValidate
          disabled={busy}
        >
          Resend confirmation link
        </button>
      )}
      {login && (
        <Link className="block py-1 text-sm" href="/forgot-password">
          Forgot password?
        </Link>
      )}
    </form>
  );
}
