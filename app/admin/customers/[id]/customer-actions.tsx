"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmDialog } from "@/components/admin-confirm-dialog";
import { StatusMessage } from "@/components/status-message";

type Props = {
  id: string;
  email: string;
  emailVerified: boolean;
  hasPassword: boolean;
  banned: boolean;
  anonymized: boolean;
  /** Admins (including oneself) can be neither banned nor anonymized. */
  protectedAccount: boolean;
};

type Dialog = "ban" | "revoke" | "anonymize";

/** Two equal columns; long labels wrap instead of widening the panel. */
const buttonGrid =
  "grid grid-cols-2 gap-2 *:px-2 *:text-center *:text-sm *:leading-tight";

async function post(id: string, action: string, body: object = {}) {
  const response = await fetch(`/api/admin/customers/${id}/${action}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data: { error?: string } = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "The request failed.");
}

export function CustomerActions({
  id,
  email,
  emailVerified,
  hasPassword,
  banned,
  anonymized,
  protectedAccount,
}: Props) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reason, setReason] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");

  async function run(action: string, success: string, body?: object) {
    setBusy(true);
    setError("");
    try {
      await post(id, action, body);
      setNotice(success);
      setDialog(null);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Failed.");
    } finally {
      setBusy(false);
    }
  }

  function open(next: Dialog) {
    setError("");
    setReason("");
    setConfirmEmail("");
    setDialog(next);
  }

  const canBan = !protectedAccount && !banned && !anonymized;
  const canUnban = banned && !anonymized;

  return (
    <section aria-labelledby="actions-title" className="space-y-4">
      <h2 id="actions-title" className="text-xl font-semibold">
        Actions
      </h2>
      {error && !dialog && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className={buttonGrid}>
        {!emailVerified && !anonymized && (
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => run("verify-email", "Email marked as verified.")}
          >
            Mark email verified
          </button>
        )}
        {hasPassword && !anonymized && (
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => run("password-reset", "Password reset mail queued.")}
          >
            Send password reset
          </button>
        )}
        <button
          className="btn-secondary"
          disabled={busy}
          onClick={() => open("revoke")}
        >
          Revoke all sessions
        </button>
        <a className="btn-secondary" href={`/api/admin/customers/${id}/export`} download>
          Download GDPR export
        </a>
        {canUnban && (
          <button
            className="btn-secondary"
            disabled={busy}
            onClick={() => run("unban", "Customer unbanned.")}
          >
            Unban
          </button>
        )}
      </div>
      {(canBan || (!protectedAccount && !anonymized)) && (
        <div
          role="group"
          aria-label="Restricting actions"
          className="border-t border-line pt-4"
        >
          <div className={buttonGrid}>
            {canBan && (
              <button className="btn-secondary" disabled={busy} onClick={() => open("ban")}>
                Ban…
              </button>
            )}
            {!protectedAccount && !anonymized && (
              <button
                className="btn-secondary text-danger"
                disabled={busy}
                onClick={() => open("anonymize")}
              >
                Anonymize…
              </button>
            )}
          </div>
        </div>
      )}
      <StatusMessage>{notice}</StatusMessage>

      <ConfirmDialog
        title="Revoke all sessions?"
        open={dialog === "revoke"}
        busy={busy}
        error={error}
        confirmLabel="Revoke sessions"
        onClose={() => setDialog(null)}
        onConfirm={() => run("revoke-sessions", "All sessions revoked.")}
      >
        <p className="text-sm text-ink-mute">
          The customer is signed out on every device and has to sign in again.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        title="Ban this customer?"
        open={dialog === "ban"}
        busy={busy}
        error={error}
        confirmLabel="Ban customer"
        onClose={() => setDialog(null)}
        onConfirm={() =>
          run("ban", "Customer banned.", { reason: reason.trim() })
        }
      >
        <p className="text-sm text-ink-mute">
          The customer cannot sign in and all sessions end. Existing orders and
          download links are not affected.
        </p>
        <label className="form-label space-y-2">
          Reason (optional, internal)
          <textarea
            className="field h-24 py-2"
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
      </ConfirmDialog>

      <ConfirmDialog
        title="Anonymize this customer?"
        open={dialog === "anonymize"}
        busy={busy}
        error={error}
        confirmLabel="Anonymize permanently"
        confirmDisabled={confirmEmail !== email}
        onClose={() => setDialog(null)}
        onConfirm={() =>
          run("anonymize", "Customer anonymized.", { confirm: confirmEmail })
        }
      >
        <p className="text-sm text-ink-mute">
          This cannot be undone. The email and name are removed, the account is
          banned for good, and sessions, passwords and open tokens are deleted.
          Orders are kept for the retention duty, with the email replaced.
        </p>
        <label className="form-label space-y-2">
          Type <span className="break-all font-mono">{email}</span> to confirm
          <input
            className="field"
            value={confirmEmail}
            onChange={(event) => setConfirmEmail(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
      </ConfirmDialog>
    </section>
  );
}
