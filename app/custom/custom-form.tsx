"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import {
  checkBrief,
  customConsentText,
  maxLengths,
  motifs,
  readBrief,
  screens,
  type Brief,
  type BriefErrors,
} from "@/lib/custom-order-rules";

type Errors = BriefErrors & { consent?: string };

/** In the order of the form, so that the first error gets the focus. */
const fields = [
  "motif",
  "description",
  "screen",
  "rights",
  "consent",
] as const;

const legalLinks = [
  ["/terms", "Terms and Conditions"],
  ["/privacy", "Privacy Policy"],
  ["/withdrawal", "Right of withdrawal"],
];

const rightsText =
  "I have the rights to this motif, and it shows no crest, logo, film or game character, recognisable person or other people’s artwork.";

export function CustomForm({
  draft,
  price,
  priceCents,
  priceNote,
}: {
  draft: Brief | null;
  price: string;
  /** What the page shows; the checkout never charges more. */
  priceCents: number;
  priceNote?: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<{ text: string; account?: string }>();
  const [busy, setBusy] = useState(false);
  const [length, setLength] = useState(draft?.description.length ?? 0);

  function show(found: Errors) {
    setErrors(found);
    const first = fields.find((field) => found[field]);
    if (first)
      (form.current?.elements.namedItem(first) as HTMLElement | null)?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const values = readBrief((field) => data.get(field));
    const consent = data.get("consent") !== null;
    const found: Errors = checkBrief(values);
    if (!consent) found.consent = "Please confirm this to order.";
    setFailure(undefined);
    show(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const response = await fetch("/api/custom/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...values,
          consent,
          consentText: customConsentText,
          expectedTotal: priceCents,
        }),
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.url) {
        window.location.assign(result.url);
        return;
      }
      setFailure({
        text: result?.error ?? "The request failed.",
        account: result?.account,
      });
      show(result?.errors ?? {});
    } catch {
      setFailure({ text: "The request failed. Please try again." });
    }
    setBusy(false);
  }

  const described = (field: keyof Errors, hint?: string) => ({
    "aria-invalid": errors[field] ? true : undefined,
    "aria-describedby":
      [errors[field] && `custom-${field}-error`, hint]
        .filter(Boolean)
        .join(" ") || undefined,
  });
  const error = (field: keyof Errors) =>
    errors[field] && (
      <p id={`custom-${field}-error`} className="text-sm text-danger">
        {errors[field]}
      </p>
    );

  return (
    <form
      ref={form}
      noValidate
      className="grid gap-5 rounded-md bg-surface p-4 sm:p-6"
      onSubmit={submit}
    >
      <div className="grid gap-1">
        <label className="form-label" htmlFor="custom-motif">
          Kind of motif
        </label>
        <select
          id="custom-motif"
          name="motif"
          required
          defaultValue={draft?.motif ?? ""}
          className="field"
          {...described("motif")}
        >
          <option value="" disabled>
            Choose one
          </option>
          {motifs.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {error("motif")}
      </div>
      <div className="grid gap-1">
        <label className="form-label" htmlFor="custom-description">
          Description
        </label>
        <textarea
          id="custom-description"
          name="description"
          required
          rows={6}
          maxLength={maxLengths.description}
          defaultValue={draft?.description ?? ""}
          onChange={(event) => setLength(event.target.value.length)}
          className="field h-auto py-2"
          {...described("description", "custom-description-hint")}
        />
        <p id="custom-description-hint" className="text-sm text-ink-mute">
          What should it show, and what matters to you? {length} of{" "}
          {maxLengths.description} characters.
        </p>
        {error("description")}
      </div>
      <div className="grid gap-1">
        <label className="form-label" htmlFor="custom-screen">
          Your screen
        </label>
        <select
          id="custom-screen"
          name="screen"
          defaultValue={draft?.screen ?? ""}
          className="field"
          {...described("screen")}
        >
          {screens.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {error("screen")}
      </div>
      <div className="grid gap-3 border-t border-line pt-4">
        {(
          [
            ["rights", rightsText],
            ["consent", customConsentText],
          ] as const
        ).map(([name, text]) => (
          <div key={name} className="grid gap-1">
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                name={name}
                required
                className="mt-1 size-4 shrink-0 accent-action"
                {...described(name)}
              />
              <span>{text}</span>
            </label>
            {error(name)}
          </div>
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {legalLinks.map(([href, label]) => (
          <li key={href}>
            <Link
              href={href}
              className="inline-block min-h-6 text-ink underline underline-offset-4"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
      <div className="flex items-start justify-between gap-4 border-t border-line pt-4">
        <div>
          <span className="font-medium">Total</span>
          {priceNote && <p className="text-sm text-ink-mute">{priceNote}</p>}
        </div>
        <strong className="price whitespace-nowrap">{price}</strong>
      </div>
      {/* Busy is not disabled, so the focus stays; submit() ignores it. */}
      <button
        type="submit"
        aria-disabled={busy || undefined}
        className="btn h-auto min-h-11 w-full py-2 text-center"
      >
        Order with obligation to pay · {price}
      </button>
      <div role="alert" className="text-sm text-danger empty:hidden">
        {failure?.text ??
          (Object.keys(errors).length ? "Please check the form." : null)}
        {failure?.account && (
          <>
            {" "}
            <Link href={failure.account} className="underline">
              Open your orders
            </Link>
          </>
        )}
      </div>
    </form>
  );
}
