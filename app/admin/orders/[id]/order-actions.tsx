"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/admin-confirm-dialog";
import { adminApi } from "@/components/admin-api";
import { Toast } from "@/components/toast";
import { maxNoteLength } from "@/lib/order-admin-rules";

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
  linkBlocker,
}: {
  id: string;
  email: string;
  mailed: boolean;
  /** Why the action is not possible, or null. */
  mailBlocker: string | null;
  linkBlocker: string | null;
}) {
  const { busy, error, setError, notice, run } = useOrderAction(id);
  const [confirming, setConfirming] = useState(false);
  const mailLabel = mailed ? "Resend email" : "Send order email";
  const reasons = [...new Set([mailBlocker, linkBlocker])].filter(Boolean);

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

  return (
    <section aria-labelledby="actions-title" className="space-y-4">
      <h2 id="actions-title" className="text-xl font-semibold">
        Actions
      </h2>
      {error && !confirming && (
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
          disabled={busy || linkBlocker !== null}
          onClick={() =>
            run("renew-links", {}, () => "New download links created.")
          }
        >
          Renew download links
        </button>
      </div>
      <p className="text-sm text-ink-mute">
        {reasons.length > 0
          ? reasons.join(" ")
          : "Renewing sends no email. Links sent earlier stay valid until they expire."}
      </p>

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

      <Toast message={notice} />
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
      <Toast message={notice} />
    </section>
  );
}
