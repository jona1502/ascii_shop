"use client";

import { useState } from "react";

export function ResendLinks({
  orderId,
  email,
}: {
  orderId: string;
  email: string;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function resend() {
    setPending(true);
    setMessage("");
    try {
      const result = await fetch("/api/orders/resend-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, email }),
      });
      setMessage(
        result.ok
          ? "Neue Links wurden angefordert. Prüfe dein E-Mail-Postfach."
          : result.status === 429
            ? "Bitte warte, bevor du erneut Links anforderst."
            : "Die Links konnten gerade nicht angefordert werden.",
      );
    } catch {
      setMessage("Die Links konnten gerade nicht angefordert werden.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        className="text-sm underline disabled:opacity-50"
        onClick={resend}
        disabled={pending}
      >
        Neue Download-Links anfordern
      </button>
      {message && (
        <p role="status" className="text-sm text-slate-300">
          {message}
        </p>
      )}
    </div>
  );
}
