"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { CartEntry } from "@/lib/types";

type Item = CartEntry & { title: string; label: string; price: string | null };

async function request(path: string, method: string, payload: object) {
  const response = await fetch(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(data?.error ?? "Die Anfrage ist fehlgeschlagen.");
  return data;
}

export function CartControls({
  items,
  total,
}: {
  items: Item[];
  total: string;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);

  async function remove({ scene, package: packageId }: CartEntry) {
    setBusy(true);
    setError("");
    try {
      await request("/api/cart", "DELETE", { scene, package: packageId });
      router.refresh();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Entfernen fehlgeschlagen.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!consent || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await request("/api/checkout", "POST", { consent });
      window.location.assign(result.url);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Checkout fehlgeschlagen.",
      );
      setBusy(false);
    }
  }

  return (
    <>
      <ul className="divide-y divide-slate-700 border-y border-slate-700">
        {items.map((item) => (
          <li
            key={`${item.scene}:${item.package}`}
            className="grid gap-3 py-5 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-6"
          >
            <div>
              <Link
                href={`/produkt/${item.scene}`}
                className="font-semibold hover:text-emerald-300"
              >
                {item.title}
              </Link>
              <p className="text-sm text-slate-400">{item.label}</p>
            </div>
            <span>{item.price ?? "Nicht verfügbar"}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => remove(item)}
              className="w-fit border border-slate-600 px-3 py-2 text-sm hover:border-emerald-300 disabled:opacity-50"
            >
              Entfernen
              <span className="sr-only">
                {" "}
                {item.title}, {item.label}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <form className="ml-auto mt-8 grid max-w-xl gap-5" onSubmit={checkout}>
        <p className="flex items-center justify-between gap-4">
          <span>Summe inkl. Umsatzsteuer</span>
          <strong>{total}</strong>
        </p>
        <label className="flex items-start gap-3 border border-slate-700 p-4 text-sm leading-6">
          <input
            type="checkbox"
            required
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            className="mt-1 size-4 shrink-0 accent-emerald-300"
          />
          <span>
            Ich stimme ausdrücklich zu, dass die Lieferung der digitalen Inhalte
            vor Ablauf der Widerrufsfrist beginnt. Mir ist bekannt, dass ich mit
            Beginn der Lieferung mein Widerrufsrecht verliere.
          </span>
        </label>
        <Link
          href="/widerruf"
          className="w-fit text-sm text-emerald-300 underline underline-offset-4"
        >
          Widerrufsbelehrung
        </Link>
        {error && (
          <p role="alert" className="text-sm text-red-300">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={!consent || busy || items.some((item) => !item.price)}
          className="border border-emerald-300 bg-emerald-300 px-5 py-3 font-semibold text-slate-950 hover:bg-emerald-200 disabled:opacity-50"
        >
          Zur Kasse
        </button>
      </form>
    </>
  );
}
