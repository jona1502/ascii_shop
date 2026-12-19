"use client";

import { useState } from "react";
import { Toast } from "@/components/toast";

export function ResendLinks({
  orderId,
  email,
}: {
  orderId: string;
  email: string;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");

  async function resend() {
    setPending(true);
    setMessage("");
    setFailure("");
    try {
      const result = await fetch("/api/orders/resend-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, email }),
      });
      if (result.ok) {
        setMessage(
          "Neue Links wurden angefordert. Prüfe dein E-Mail-Postfach.",
        );
      } else {
        setFailure(
          result.status === 429
            ? "Bitte warte, bevor du erneut Links anforderst."
            : "Die Links konnten gerade nicht angefordert werden.",
        );
      }
    } catch {
      setFailure("Die Links konnten gerade nicht angefordert werden.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        className="min-h-11 text-sm hover:underline disabled:text-ink-faint"
        onClick={resend}
        disabled={pending}
      >
        Neue Download-Links anfordern
      </button>
      {failure && (
        <p role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}
      <Toast message={message} />
    </div>
  );
}
