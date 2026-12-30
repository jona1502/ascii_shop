"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi } from "@/components/admin-api";
import { ConfirmDialog } from "@/components/admin-confirm-dialog";
import { StatusMessage } from "@/components/status-message";

/** "Deliver files", with a question while the customer has not approved. */
export function DeliverButton({
  id,
  approved,
  disabled,
}: {
  id: string;
  approved: boolean;
  disabled: boolean;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function deliver() {
    setBusy(true);
    setError("");
    const result = await adminApi("POST", `/api/admin/custom/${id}/deliver`, {
      confirm: !approved,
    });
    setBusy(false);
    if (result.ok) setAsking(false);
    else setError(result.error);
    // The panel then shows the delivery, or what has changed.
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        className="btn"
        disabled={disabled || busy}
        onClick={() => (approved ? deliver() : setAsking(true))}
      >
        {busy ? "Working…" : "Deliver files"}
      </button>
      {error && !asking && (
        <p role="alert" className="break-words text-sm text-danger">
          {error}
        </p>
      )}
      <ConfirmDialog
        title="Deliver without approval?"
        open={asking}
        busy={busy}
        error={error}
        confirmLabel="Deliver anyway"
        onClose={() => setAsking(false)}
        onConfirm={deliver}
      >
        <p className="text-sm">
          The customer has not said that they are happy with it. They get the
          download mail right away.
        </p>
      </ConfirmDialog>
    </>
  );
}

/** For a delivered order whose download mail never went out. */
export function SendMailButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function send() {
    setBusy(true);
    setError("");
    setNotice("");
    const result = await adminApi(
      "POST",
      `/api/admin/orders/${orderId}/resend-mail`,
      {},
    );
    setBusy(false);
    if (result.ok) setNotice("Download mail sent.");
    else setError(result.error);
    router.refresh();
  }

  return (
    <>
      <button type="button" className="btn" disabled={busy} onClick={send}>
        {busy ? "Working…" : "Send download mail"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <StatusMessage>{notice}</StatusMessage>
    </>
  );
}
