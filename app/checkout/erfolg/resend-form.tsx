"use client";

import { Toast } from "@/components/toast";
import { useState, type FormEvent } from "react";

export function ResendForm() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
    setError("");
    try {
      const response = await fetch("/api/orders/resend-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: data.get("orderId"),
          email: data.get("email"),
        }),
      });
      if (response.ok)
        setMessage(
          "Wenn die Angaben zu einer bezahlten Bestellung passen, erhältst du neue Links per E-Mail.",
        );
      else if (response.status === 429)
        setError("Bitte warte, bevor du es erneut versuchst.");
      else if (response.status === 400)
        setError("Bitte prüfe Bestellnummer und E-Mail-Adresse.");
      else
        setError("Deine Anfrage konnte gerade nicht entgegengenommen werden.");
    } catch {
      setError("Deine Anfrage konnte gerade nicht entgegengenommen werden.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="form-label space-y-1">
        <span>Bestellnummer</span>
        <input
          className="field"
          name="orderId"
          required
          pattern="[a-zA-Z0-9]{20,40}"
          minLength={20}
          maxLength={40}
        />
      </label>
      <label className="form-label space-y-1">
        <span>E-Mail-Adresse beim Kauf</span>
        <input
          className="field"
          name="email"
          autoComplete="email"
          type="email"
          required
          maxLength={254}
        />
      </label>
      <button className="btn w-full" disabled={pending}>
        {pending ? "Wird angefordert …" : "Neue Links anfordern"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {message && <Toast message={message} />}
    </form>
  );
}
