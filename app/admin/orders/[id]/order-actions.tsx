"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/admin-confirm-dialog";
import { adminApi } from "@/components/admin-api";
import { priceText } from "@/components/price-text";
import { StatusMessage } from "@/components/status-message";
import { maxNoteLength } from "@/lib/order-admin-rules";
import { parseEuroAmount } from "@/lib/refund-rules";

/** Shared request state of the buttons and the note form. */
function useOrderAction(id: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run<T>(
    action: string,
    body: object,
    success: (data: T) => string,
  ) {
    setBusy(true);
    setError("");
    // Cleared first, so the same message shows again.
    setNotice("");
    const result = await adminApi<T>(
      "POST",
      `/api/admin/orders/${id}/${action}`,
      body,
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      // A failed mail is logged too: show it.
      router.refresh();
      return null;
    }
    setNotice(success(result.data));
    router.refresh();
    return result.data;
  }

  return { busy, error, setError, notice, run };
}

export function OrderActions({
  id,
  email,
  mailed,
  mailBlocker,
  emailBlocker,
  linkBlocker,
  revocableLinks,
  accountAccess,
  refundedAmount,
  refundable,
  refundBlocker,
  inquiry,
}: {
  id: string;
  email: string;
  mailed: boolean;
  /** Why the action is not possible, or null. */
  mailBlocker: string | null;
  emailBlocker: string | null;
  linkBlocker: string | null;
  /** Unexpired links that are not revoked yet. */
  revocableLinks: number;
  /** The customer can download from the account, links or not. */
  accountAccess: boolean;
  refundedAmount: number;
  /** Cents that can still be refunded. */
  refundable: number;
  refundBlocker: string | null;
  /** The bank is asking about the payment, which can still be refunded. */
  inquiry: boolean;
}) {
  const { busy, error, setError, notice, run } = useOrderAction(id);
  const [confirming, setConfirming] = useState(false);
  const [revoking, setRevoking] = useState(false);
  // The refunded amount when the dialog opened, null while it is closed. A
  // retry has to send this, not the value of a page refreshed in between.
  const [refundBase, setRefundBase] = useState<number | null>(null);
  const refunding = refundBase !== null;
  const outdated = refunding && refundBase !== refundedAmount;
  const [refundText, setRefundText] = useState("");
  const refundAmount = parseEuroAmount(refundText);
  const refundValid =
    !outdated && refundAmount !== null && refundAmount <= refundable;
  // Null while the dialog is closed.
  const [newEmail, setNewEmail] = useState<string | null>(null);
  const changingEmail = newEmail !== null;
  const [checked, setChecked] = useState(false);
  const mailLabel = mailed ? "Resend email" : "Send order email";
  const reasons = [
    ...new Set([mailBlocker, linkBlocker, refundBlocker]),
  ].filter(Boolean);

  async function resend() {
    const data = await run<{ mail: "sent" | "already" }>(
      "resend-mail",
      {},
      ({ mail }) =>
        mail === "already"
          ? "The email had already been sent."
          : "Email sent.",
    );
    if (data) setConfirming(false);
  }

  async function revoke() {
    const data = await run<{ links: number }>(
      "revoke-links",
      {},
      ({ links }) =>
        links === 0
          ? "Download access revoked."
          : links === 1
            ? "1 link revoked."
            : `${links} links revoked.`,
    );
    if (data) setRevoking(false);
  }

  async function changeEmail() {
    if (!checked || !newEmail?.trim()) return;
    const data = await run<{ mail: "sent" | "already" | "unpaid" | "failed" }>(
      "email",
      { email: newEmail, confirmed: checked },
      ({ mail }) =>
        mail === "sent" || mail === "already"
          ? "Email address changed and order email sent."
          : "Email address changed.",
    );
    if (!data) return;
    setNewEmail(null);
    if (data.mail === "failed")
      setError(
        "The address was changed, but the email could not be sent. Old links are revoked. Use “Send order email” to try again.",
      );
    if (data.mail === "unpaid")
      setError(
        "The address was changed, but no email was sent: the order has no downloads any more.",
      );
  }

  async function refund() {
    if (!refundValid) return;
    const data = await run<{ replayed: boolean; status: string | null }>(
      "refund",
      { amount: refundAmount, refundedAmount: refundBase },
      ({ replayed, status }) => {
        if (status === "requires_action")
          return "Stripe needs further action before this refund is paid. Check the payment in Stripe.";
        return replayed
          ? "This refund was already submitted. The order updates once Stripe confirms it."
          : "Refund sent. The order updates once Stripe confirms it.";
      },
    );
    if (data) setRefundBase(null);
  }

  return (
    <section aria-labelledby="actions-title" className="space-y-4">
      <h2 id="actions-title" className="text-xl font-semibold">
        Actions
      </h2>
      {error && !confirming && !revoking && !refunding && !changingEmail && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          className="btn-secondary"
          disabled={busy || mailBlocker !== null}
          onClick={() => {
            setError("");
            setConfirming(true);
          }}
        >
          {mailLabel}…
        </button>
        <button
          className="btn-secondary"
          disabled={busy || emailBlocker !== null}
          onClick={() => {
            setError("");
            setChecked(false);
            setNewEmail("");
          }}
        >
          Change email…
        </button>
        <button
          className="btn-secondary"
          disabled={busy || linkBlocker !== null}
          onClick={() =>
            run("renew-links", {}, () => "New download links created.")
          }
        >
          Renew download links
        </button>
        <button
          className="btn-secondary"
          disabled={busy || (revocableLinks === 0 && !accountAccess)}
          onClick={() => {
            setError("");
            setRevoking(true);
          }}
        >
          Revoke links…
        </button>
        <button
          className="btn-secondary"
          disabled={busy || refundBlocker !== null}
          onClick={() => {
            setError("");
            setRefundText((refundable / 100).toFixed(2));
            setRefundBase(refundedAmount);
          }}
        >
          Refund…
        </button>
      </div>
      <StatusMessage>{notice}</StatusMessage>
      <p className="text-sm text-ink-mute">
        {reasons.length > 0
          ? reasons.join(" ")
          : "Renewing sends no email. Links sent earlier stay valid until they expire or are revoked."}
      </p>
      {emailBlocker && emailBlocker !== mailBlocker && (
        <p className="text-sm text-ink-mute">{emailBlocker}</p>
      )}

      <ConfirmDialog
        title={`${mailLabel}?`}
        open={confirming}
        busy={busy}
        error={error}
        confirmLabel={mailLabel}
        onClose={() => {
          setConfirming(false);
          setError("");
        }}
        onConfirm={resend}
      >
        <p className="text-sm text-ink-mute">
          {mailed
            ? "An email with new download links goes to "
            : "The order confirmation with download links goes to "}
          <span className="break-all font-mono">{email}</span>.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        title="Change email address?"
        open={changingEmail}
        busy={busy}
        error={error}
        confirmLabel="Change and send"
        confirmDisabled={!checked || !newEmail?.trim()}
        onClose={() => {
          setNewEmail(null);
          setError("");
        }}
        onConfirm={changeEmail}
      >
        <p className="text-sm text-ink-mute">
          Current address: <span className="break-all font-mono">{email}</span>
        </p>
        <p className="text-sm text-ink-mute">
          All download links sent so far stop working, and the order
          confirmation with new links goes to the new address. If that address
          belongs to a verified account, the order moves to it and the address
          cannot be changed again.
        </p>
        <label className="block space-y-1 text-sm">
          <span>New email address</span>
          <input
            className="field"
            type="email"
            autoComplete="off"
            required
            value={newEmail ?? ""}
            onChange={(event) => setNewEmail(event.target.value)}
          />
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={checked}
            onChange={(event) => setChecked(event.target.checked)}
          />
          <span>
            I checked that the person asking is the buyer, and the new address
            is theirs.
          </span>
        </label>
      </ConfirmDialog>

      <ConfirmDialog
        title="Revoke download links?"
        open={revoking}
        busy={busy}
        error={error}
        confirmLabel="Revoke links"
        onClose={() => {
          setRevoking(false);
          setError("");
        }}
        onConfirm={revoke}
      >
        <p className="text-sm text-ink-mute">
          All download links of this order stop working, including shop links
          in emails already sent. A download that has just started can still
          finish. You can create new links afterwards.
        </p>
        {/* Remove 7 days after the download route went live. */}
        <p className="text-sm">
          Older emails hold direct storage addresses instead of shop links.
          Those cannot be revoked and work for up to 7 days.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        title="Refund payment?"
        open={refunding}
        busy={busy}
        error={error}
        confirmLabel={
          refundValid ? `Refund ${priceText(refundAmount)}` : "Refund"
        }
        confirmDisabled={!refundValid}
        onClose={() => {
          setRefundBase(null);
          setError("");
        }}
        onConfirm={refund}
      >
        <p className="text-sm text-ink-mute">
          The money goes back through Stripe and cannot be taken again. A full
          refund ends the downloads, a partial one keeps them.
        </p>
        {inquiry && (
          <p className="text-sm">
            The bank has an open inquiry. Only a full refund settles it, after
            a partial one it can still become a dispute.
          </p>
        )}
        <p className="text-sm">
          Already refunded: {priceText(refundedAmount)}
        </p>
        {outdated && (
          <p role="alert" className="text-sm text-danger">
            The refunded amount changed while this dialog was open. Close it
            and check the order before you refund again.
          </p>
        )}
        <label className="block space-y-1 text-sm">
          <span>Amount in EUR, at most {priceText(refundable)}</span>
          <input
            className="field"
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={(!outdated && !refundValid) || undefined}
            value={refundText}
            onChange={(event) => setRefundText(event.target.value)}
          />
        </label>
      </ConfirmDialog>

    </section>
  );
}

export function OrderNote({ id, note }: { id: string; note: string | null }) {
  const { busy, error, notice, run } = useOrderAction(id);
  const [text, setText] = useState(note ?? "");

  async function save(event: FormEvent) {
    event.preventDefault();
    const data = await run<{ note: string | null }>(
      "note",
      { note: text },
      () => "Note saved.",
    );
    if (data) setText(data.note ?? "");
  }

  return (
    <section aria-labelledby="note-title" className="space-y-4">
      <h2 id="note-title" className="text-xl font-semibold">
        Internal note
      </h2>
      <form className="max-w-2xl space-y-3" onSubmit={save}>
        <textarea
          aria-labelledby="note-title"
          aria-describedby="note-hint"
          className="field h-32 py-2"
          maxLength={maxNoteLength}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <p id="note-hint" className="text-sm text-ink-mute">
          Not shown to the customer, but part of their GDPR export.
        </p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button className="btn-secondary" disabled={busy}>
          {busy ? "Saving…" : "Save note"}
        </button>
      </form>
      <StatusMessage>{notice}</StatusMessage>
    </section>
  );
}
