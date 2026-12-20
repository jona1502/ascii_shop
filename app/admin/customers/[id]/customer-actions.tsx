"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Toast } from "@/components/toast";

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

async function post(id: string, action: string, body: object = {}) {
  const response = await fetch(`/api/admin/customers/${id}/${action}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data: { error?: string } = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "The request failed.");
}

/** Modal built on <dialog>: focus stays inside, Escape closes it. */
function ConfirmDialog({
  title,
  open,
  busy,
  error,
  confirmLabel,
  confirmDisabled = false,
  onClose,
  onConfirm,
  children,
}: {
  title: string;
  open: boolean;
  busy: boolean;
  error: string;
  confirmLabel: string;
  confirmDisabled?: boolean;
  onClose: () => void;
  onConfirm: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function submit(event: FormEvent) {
    event.preventDefault();
    onConfirm();
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-title"
      onClose={onClose}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-md border border-line-strong bg-canvas p-6 text-ink backdrop:bg-black/40"
    >
      <form className="space-y-4" onSubmit={submit}>
        <h2 id="confirm-title" className="text-lg font-semibold">
          {title}
        </h2>
        {children}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="btn-secondary"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>
          <button className="btn" disabled={busy || confirmDisabled}>
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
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
      <div className="flex flex-wrap gap-2">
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
        {canBan && (
          <button className="btn-secondary" disabled={busy} onClick={() => open("ban")}>
            Ban…
          </button>
        )}
        {!protectedAccount && !anonymized && (
          <button
            className="min-h-11 px-3 font-medium text-danger hover:underline disabled:text-ink-faint"
            disabled={busy}
            onClick={() => open("anonymize")}
          >
            Anonymize…
          </button>
        )}
      </div>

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

      <Toast message={notice} />
    </section>
  );
}
