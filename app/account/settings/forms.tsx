"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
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
  /** Gets the props that tie the error of the form to a field. */
  children: (field: { "aria-describedby"?: string }) => ReactNode;
}) {
  const [result, setResult] = useState<Feedback>();
  const [pending, setPending] = useState(false);
  const errorId = useId();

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
        message: "The request failed.",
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
      {children({ "aria-describedby": result?.error ? errorId : undefined })}
      {result?.error && (
        <p id={errorId} role="alert" className="text-sm text-danger">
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
    <div className="account-settings">
      <SettingsForm
        title="Profile"
        button="Save name"
        onSave={async (form) => {
          const { error } = await authClient.updateUser({
            name: String(form.get("name")).trim(),
          });
          return feedback(
            error,
            "Your name could not be saved.",
            "Your name has been saved.",
          );
        }}
      >
        {(field) => (
          <>
            <label className="form-label space-y-2">
              Display name
              <input
                className="field"
                {...field}
                name="name"
                autoComplete="name"
                defaultValue={name}
                maxLength={100}
                required
              />
            </label>
          </>
        )}
      </SettingsForm>
      <SettingsForm
        title="Change email address"
        button="Request change"
        onSave={async (form) => {
          const { error } = await authClient.changeEmail({
            newEmail: String(form.get("email")).trim(),
            callbackURL: "/account/settings",
          });
          return feedback(
            error,
            "The change could not be requested.",
            "Check your current inbox first, then confirm your new address.",
          );
        }}
      >
        {(field) => (
          <>
            <p className="break-all text-sm text-ink-mute">
              Current address {email}
            </p>
            <label className="form-label space-y-2">
              New email address
              <input
                className="field"
                {...field}
                name="email"
                type="email"
                autoComplete="email"
                required
              />
            </label>
          </>
        )}
      </SettingsForm>
      <SettingsForm
        title="Change password"
        button="Save password"
        onSave={async (form) => {
          const { error } = await authClient.changePassword({
            currentPassword: String(form.get("current")),
            newPassword: String(form.get("next")),
            revokeOtherSessions: true,
          });
          return feedback(
            error,
            "Your password could not be changed.",
            "Your password has been saved.",
          );
        }}
      >
        {(field) => (
          <>
            <label className="form-label space-y-2">
              Current password
              <input
                className="field"
                {...field}
                name="current"
                type="password"
                autoComplete="current-password"
                maxLength={128}
                required
              />
            </label>
            <label className="form-label space-y-2">
              New password
              <input
                className="field"
                {...field}
                name="next"
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                required
              />
            </label>
          </>
        )}
      </SettingsForm>
      <p className="account-danger-label">Danger zone</p>
      <SettingsForm
        title="Delete account"
        button="Delete account"
        destructive
        onSave={async (form) => {
          const { error } = await authClient.deleteUser({
            password: String(form.get("password")),
            callbackURL: "/",
          });
          return feedback(
            error,
            "The deletion could not be requested.",
            "Confirm the deletion using the link in your inbox.",
          );
        }}
      >
        {(field) => (
          <>
            <p className="text-sm text-ink-mute">
              Deleting your account removes your access to your order
              history.
            </p>
            <label className="form-label space-y-2">
              Current password
              <input
                className="field"
                {...field}
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={128}
                required
              />
            </label>
          </>
        )}
      </SettingsForm>
    </div>
  );
}
