"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { authFailure } from "@/lib/auth-failure";
import { safeReturnPath } from "@/lib/return-path";

import { ConfirmCode } from "./confirm-code";
import { PasswordField } from "@/components/password-field";
import { StatusMessage } from "@/components/status-message";

type Mode = "login" | "register" | "request" | "reset";

/** What was entered, kept while the address is being confirmed. */
type Pending = {
  name: string;
  email: string;
  password: string;
  sendError?: string;
};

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
  const [pending, setPending] = useState<Pending>();
  // Filled in again after going back to correct the address.
  const [draft, setDraft] = useState<Pending>();
  const reset = mode === "reset";
  const request = mode === "request";
  const login = mode === "login";
  const register = mode === "register";
  // Taken along when switching between signing in and signing up.
  const back = safeReturnPath(next);
  const query =
    back === safeReturnPath(undefined)
      ? ""
      : `?next=${encodeURIComponent(back)}`;
  // Read out again when the focus returns to a field.
  const described = failure ? "auth-error" : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setBusy(true);
    setMessage("");
    setFailure("");
    try {
      if (login) {
        const { error } = await authClient.signIn.email({ email, password });
        if (!error) {
          await finishLogin(next);
        } else if (error.code === "EMAIL_NOT_VERIFIED") {
          const sent = await authClient.emailOtp.sendVerificationOtp({
            email,
            type: "email-verification",
          });
          setPending({
            name,
            email,
            password,
            sendError: sent.error
              ? authFailure(sent.error, "The code could not be sent.")
              : "",
          });
        } else {
          setFailure(
            authFailure(
              error,
              "Sign-in failed. Check your email address and password.",
              support,
            ),
          );
        }
      } else if (register) {
        const { error } = await authClient.signUp.email({
          name,
          email,
          password,
        });
        if (error)
          setFailure(authFailure(error, "Sign-up failed. Check your details."));
        else setPending({ name, email, password });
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

  if (pending)
    return (
      <ConfirmCode
        email={pending.email}
        password={pending.password}
        sendError={pending.sendError}
        support={support}
        signInHref={register ? `/sign-in${query}` : undefined}
        onConfirmed={() => finishLogin(next)}
        onBack={() => {
          setDraft(pending);
          setPending(undefined);
        }}
      />
    );

  const [label, working] = login
    ? ["Sign in", "Signing in…"]
    : register
      ? ["Sign up", "Signing up…"]
      : request
        ? ["Request link", "Sending…"]
        : ["Save password", "Saving…"];

  return (
    <form className="space-y-6" onSubmit={submit}>
      {register && (
        <label className="form-label space-y-2">
          Name
          <input
            className="field"
            name="name"
            autoComplete="name"
            defaultValue={draft?.name}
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
            defaultValue={draft?.email}
            autoFocus={Boolean(draft)}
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
      <button className="btn w-full" aria-disabled={busy || undefined}>
        {busy ? working : label}
      </button>
      {failure && (
        <p id="auth-error" role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}
      <StatusMessage>{message}</StatusMessage>
      {login && (
        <Link className="block py-1 text-sm" href="/forgot-password">
          Forgot password?
        </Link>
      )}
      {login && query && (
        <p className="text-sm text-ink-mute">
          New here?{" "}
          <Link
            href={`/sign-up${query}`}
            className="inline-block min-h-6 text-ink underline underline-offset-4"
          >
            Sign up
          </Link>
        </p>
      )}
    </form>
  );
}
