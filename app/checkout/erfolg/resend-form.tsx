"use client";

import { useState, type FormEvent } from "react";

export function ResendForm() {
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setMessage("");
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
        setMessage("Bitte warte, bevor du es erneut versuchst.");
      else if (response.status === 400)
        setMessage("Bitte prüfe Bestellnummer und E-Mail-Adresse.");
      else
        setMessage(
          "Deine Anfrage konnte gerade nicht entgegengenommen werden.",
        );
    } catch {
      setMessage("Deine Anfrage konnte gerade nicht entgegengenommen werden.");
    } finally {
      setPending(false);
    }
  }

  const inputClass =
    "block w-full border border-slate-600 bg-slate-950 px-3 py-2";
  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block space-y-1">
        <span>Bestellnummer</span>
        <input
          className={inputClass}
          name="orderId"
          required
          minLength={20}
          maxLength={40}
        />
      </label>
      <label className="block space-y-1">
        <span>E-Mail-Adresse beim Kauf</span>
        <input
          className={inputClass}
          name="email"
          autoComplete="email"
          type="email"
          required
          maxLength={254}
        />
      </label>
      <button
        className="border border-cyan-300 px-4 py-2 text-cyan-300 hover:bg-cyan-300 hover:text-slate-950 disabled:opacity-50"
        disabled={pending}
      >
        {pending ? "Wird angefordert …" : "Neue Links anfordern"}
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
