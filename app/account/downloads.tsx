"use client";

import { useState } from "react";
import { StatusMessage } from "@/components/status-message";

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
          "New links have been requested. Check your inbox.",
        );
      } else {
        setFailure(
          result.status === 429
            ? "Please wait before requesting links again."
            : "The links could not be requested right now.",
        );
      }
    } catch {
      setFailure("The links could not be requested right now.");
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
        Request new links
      </button>
      {failure && (
        <p role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}
      <StatusMessage>{message}</StatusMessage>
    </div>
  );
}
