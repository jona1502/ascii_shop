"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi } from "./admin-api";
import { StatusMessage } from "./status-message";

export function WithdrawalActions({
  id,
  handled,
  canSend,
}: {
  id: string;
  handled: boolean;
  canSend: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function run(action: string, body: object, success: string) {
    setBusy(true);
    setError("");
    // Cleared first, so the same message shows again.
    setNotice("");
    const result = await adminApi(
      "POST",
      `/api/admin/withdrawals/${id}/${action}`,
      body,
    );
    setBusy(false);
    if (result.ok) setNotice(success);
    else setError(result.error);
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className="btn-secondary"
        disabled={busy}
        onClick={() =>
          run(
            "status",
            { handled: !handled },
            handled ? "Reopened." : "Marked as handled.",
          )
        }
      >
        {handled ? "Reopen" : "Mark as handled"}
      </button>
      {canSend && (
        <button
          type="button"
          className="btn-secondary"
          disabled={busy}
          onClick={() => run("confirmation", {}, "Confirmation sent.")}
        >
          Send confirmation
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <StatusMessage>{notice}</StatusMessage>
    </div>
  );
}
