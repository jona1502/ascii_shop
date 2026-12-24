"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import type { CartEntry } from "@/lib/types";
import { consentText } from "@/lib/consent";
import { OwnedNotice } from "@/components/owned-notice";
import { rememberedCampaign } from "@/lib/campaign-memory";
import { CartCodeField, type AppliedCode } from "./cart-code";

type Item = CartEntry & {
  title: string;
  label: string;
  price: string | null;
  poster?: string;
  /** Bought before by the signed-in customer. */
  owned: boolean;
};

const legalLinks = [
  ["/terms", "Terms and Conditions"],
  ["/privacy", "Privacy Policy"],
  ["/withdrawal", "Right of withdrawal"],
];

async function request(path: string, method: string, payload: object) {
  const response = await fetch(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? "The request failed.");
  return data;
}

export function CartControls({
  items,
  total,
  totalCents,
  priceNote,
  discount,
  discountHint,
  code,
  checkoutClosed,
  signedIn,
  countCampaign,
}: {
  items: Item[];
  total: string;
  /** What the customer sees; the checkout never charges more. */
  totalCents: number;
  /** What the total says about VAT, if anything. */
  priceNote?: string;
  discount?: { before: string; lines: { label: string; amount: string }[] };
  /** How far the next discount step is. */
  discountHint?: string;
  /** Set while discount codes are on. */
  code?: { applied: AppliedCode | null; tooSmall: boolean };
  /** Notice shown instead of the checkout button while checkout is paused. */
  checkoutClosed?: string;
  signedIn: boolean;
  /** Purchases per campaign are counted, so the checkout gets the name. */
  countCampaign: boolean;
}) {
  const router = useRouter();
  const [removeError, setRemoveError] = useState("");
  const [checkoutError, setCheckoutError] = useState("");
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const list = useRef<HTMLUListElement>(null);

  async function remove({ scene, package: packageId }: CartEntry) {
    if (busy) return;
    setBusy(true);
    setRemoveError("");
    setCheckoutError("");
    try {
      await request("/api/cart", "DELETE", { scene, package: packageId });
      // The focused button goes away with its row.
      list.current?.focus();
      router.refresh();
    } catch (failure) {
      setRemoveError(
        failure instanceof Error ? failure.message : "Could not remove item.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function checkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!consent || busy) return;
    setBusy(true);
    setCheckoutError("");
    try {
      const channel = countCampaign && rememberedCampaign();
      const result = await request("/api/checkout", "POST", {
        consent,
        consentText,
        ...(channel && { channel }),
        expectedTotal: totalCents,
      });
      window.location.assign(result.url);
    } catch (failure) {
      // Shows the current prices, also after a refusal for a changed total.
      router.refresh();
      setCheckoutError(
        failure instanceof Error ? failure.message : "Checkout failed.",
      );
      setBusy(false);
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <div>
        <ul
          ref={list}
          tabIndex={-1}
          aria-label="Cart items"
          className="divide-y divide-line border-y border-line"
        >
          {items.map((item) => (
            <li
              key={`${item.scene}:${item.package}`}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 py-4 sm:items-center sm:gap-6 sm:py-6"
            >
              <div className="aspect-video w-16 overflow-hidden rounded-sm bg-surface sm:w-24">
                {item.poster && (
                  // The public bucket serves compact, pre-rendered posters.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.poster}
                    alt=""
                    loading="lazy"
                    className="size-full object-cover"
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                )}
              </div>
              <div className="min-w-0">
                <Link
                  href={`/product/${item.scene}`}
                  className="inline-block min-h-6 break-words font-medium"
                >
                  {item.title}
                </Link>
                <p className="text-sm text-ink-mute">{item.label}</p>
                {item.owned && <OwnedNotice />}
                <button
                  type="button"
                  aria-disabled={busy || undefined}
                  onClick={() => remove(item)}
                  className="block min-h-11 text-sm text-ink hover:underline aria-disabled:text-ink-faint"
                >
                  Remove
                  <span className="sr-only">
                    {" "}
                    {item.title}, {item.label}
                  </span>
                </button>
              </div>
              <div className="text-right">
                {item.price ? (
                  <span className="price whitespace-nowrap">{item.price}</span>
                ) : (
                  <span className="text-sm text-ink-mute">Unavailable</span>
                )}
              </div>
            </li>
          ))}
        </ul>
        {removeError && (
          <p role="alert" className="mt-4 text-sm text-danger">
            {removeError}
          </p>
        )}
      </div>
      <form
        className="grid gap-4 rounded-md bg-surface p-4 sm:p-6"
        onSubmit={checkout}
      >
        {discount && (
          <dl className="grid gap-2 border-b border-line pb-4 text-sm">
            <div className="flex items-start justify-between gap-4">
              <dt>Sum before discount</dt>
              <dd className="price whitespace-nowrap">{discount.before}</dd>
            </div>
            {discount.lines.map((line) => (
              <div
                key={line.label}
                className="flex items-start justify-between gap-4"
              >
                <dt className="min-w-0 break-words">{line.label}</dt>
                <dd className="price whitespace-nowrap">{line.amount}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="font-medium">Total</span>
            {priceNote && (
              <p className="text-sm text-ink-mute">{priceNote}</p>
            )}
          </div>
          <strong className="price whitespace-nowrap">{total}</strong>
        </div>
        {discountHint && <p className="text-sm">{discountHint}</p>}
        {code && <CartCodeField {...code} />}
        <label className="flex items-start gap-3 border-t border-line pt-4 text-sm">
          <input
            type="checkbox"
            required
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            className="mt-1 size-4 shrink-0 accent-action"
          />
          <span>{consentText}</span>
        </label>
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
        {checkoutError && (
          <p role="alert" className="text-sm text-danger">
            {checkoutError}
          </p>
        )}
        {checkoutClosed && (
          <p role="status" className="text-sm text-ink-mute">
            {checkoutClosed}
          </p>
        )}
        <button
          type="submit"
          disabled={
            Boolean(checkoutClosed) ||
            !consent ||
            code?.tooSmall ||
            items.some((item) => !item.price)
          }
          // Busy is not disabled, so the focus stays; checkout() ignores it.
          aria-disabled={busy || undefined}
          className="btn w-full"
        >
          Checkout
        </button>
        {!signedIn && (
          <p className="text-sm text-ink-mute">
            No account needed to check out. Have one?{" "}
            <Link
              href="/sign-in?next=/cart"
              className="text-ink underline underline-offset-4"
            >
              Sign in
            </Link>
          </p>
        )}
      </form>
    </div>
  );
}
