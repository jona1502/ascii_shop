"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { StatusMessage } from "@/components/status-message";
import { authClient } from "@/lib/auth-client";
import { authFailure } from "@/lib/auth-failure";
import { codeDigits, codeRules } from "@/lib/email-code-rules";

/** The step after sign-up, and of a sign-in with an unconfirmed address. */
export function ConfirmCode({
  email,
  password,
  sendError = "",
  support,
  signInLink = false,
  onConfirmed,
  onBack,
}: {
  email: string;
  /** As typed in the step before: it is the password of the account. */
  password: string;
  /** Why the first code could not be sent. */
  sendError?: string;
  support?: string;
  /** For people who turn out to have an account already. */
  signInLink?: boolean;
  onConfirmed: () => Promise<void>;
  onBack: () => void;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"confirm" | "resend">();
  const [failure, setFailure] = useState(sendError);
  const [message, setMessage] = useState("");
  const [wait, setWait] = useState(codeRules.resendAfterSeconds);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function run(action: "confirm" | "resend", work: () => Promise<void>) {
    if (busy) return;
    setBusy(action);
    setFailure("");
    setMessage("");
    try {
      await work();
    } catch {
      setFailure("The request failed. Please try again later.");
    } finally {
      setBusy(undefined);
    }
  }

  function confirm(event: FormEvent) {
    event.preventDefault();
    run("confirm", async () => {
      // The password goes along, which the types of the client do not know.
      const body = { email, otp: code, password };
      const { error } = await authClient.emailOtp.verifyEmail(body);
      if (error)
        setFailure(
          authFailure(
            error,
            "Your email address could not be confirmed.",
            support,
          ),
        );
      else await onConfirmed();
    });
  }

  function resend() {
    if (wait) return;
    run("resend", async () => {
      const { error } = await authClient.emailOtp.sendVerificationOtp({
        email,
        type: "email-verification",
      });
      if (error)
        setFailure(
          authFailure(error, "The code could not be sent. Try again later."),
        );
      else {
        setCode("");
        setMessage(
          "If a confirmation is pending for this address, a new code is on its way. Only a few codes can be sent per hour: if none arrives, use the last one.",
        );
        setWait(codeRules.resendAfterSeconds);
      }
    });
  }

  return (
    <form className="space-y-4" onSubmit={confirm}>
      {/* Takes the place of the title of the page, see .auth-own-title. */}
      <div className="auth-own-title space-y-2">
        <p aria-hidden="true" className="font-mono text-sm text-ink-mute">
          {"> confirm your email"}
        </p>
        <h1
          ref={heading}
          tabIndex={-1}
          className="focus:outline-none"
          aria-describedby="code-intro"
        >
          Confirm your email
        </h1>
      </div>
      <p id="code-intro">
        If a confirmation is pending for
        {/* On a line of its own, so it only breaks if it cannot fit. */}
        <strong className="block break-words">{email}</strong>
        you&apos;ll receive a 6-digit code by email.
      </p>
      <p className="text-sm text-ink-mute">
        It is valid for 10 minutes. Check your spam folder too.
      </p>
      <label className="form-label">
        6-digit code
        <input
          className="field font-mono tracking-[0.3em]"
          value={code}
          onChange={(event) => setCode(codeDigits(event.target.value))}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern={`[0-9]{${codeRules.length}}`}
          title="The 6 digits from the email"
          aria-invalid={failure ? true : undefined}
          aria-describedby={failure ? "code-error" : undefined}
          required
        />
      </label>
      <button className="btn w-full" aria-disabled={busy ? true : undefined}>
        {busy === "confirm" ? "Confirming…" : "Confirm"}
      </button>
      {failure && (
        <p id="code-error" role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}
      <StatusMessage>{message}</StatusMessage>
      <button
        type="button"
        className="btn-secondary w-full"
        aria-disabled={busy || wait ? true : undefined}
        onClick={resend}
      >
        {busy === "resend"
          ? "Sending…"
          : wait
            ? `Resend code (${wait}s)`
            : "Resend code"}
      </button>
      <button
        type="button"
        className="block min-h-11 text-sm hover:underline"
        onClick={onBack}
      >
        Use a different address
      </button>
      {signInLink && (
        <p className="text-sm text-ink-mute">
          Already have an account?{" "}
          <Link
            href="/sign-in"
            className="inline-block min-h-6 text-ink underline underline-offset-4"
          >
            Sign in
          </Link>
        </p>
      )}
    </form>
  );
}
