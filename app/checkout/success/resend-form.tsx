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
          "If the details match a paid order, you'll receive new links by email.",
        );
      else if (response.status === 429)
        setError("Please wait before trying again.");
      else if (response.status === 400)
        setError("Check your order number and email address.");
      else
        setError("Your request could not be processed right now.");
    } catch {
      setError("Your request could not be processed right now.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="form-label space-y-1">
        <span>Order number</span>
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
        <span>Email address used for purchase</span>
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
        {pending ? "Requesting…" : "Request new links"}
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
