import type { Metadata } from "next";
import Link from "next/link";
import { DiscountForm } from "@/components/admin-discount-form";
import { DiscountToggle } from "@/components/admin-discount-toggle";
import { PromoBannerForm } from "@/components/admin-promo-banner-form";
import { requireAdmin } from "@/lib/admin";
import {
  bannerBlocker,
  statusLabels,
  type DiscountCode,
} from "@/lib/discount-code-rules";
import { DiscountError, listDiscountCodes } from "@/lib/discount-codes";
import { loadSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Admin · Discounts" };
export const dynamic = "force-dynamic";

const day = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});

async function readCodes() {
  try {
    return { ...(await listDiscountCodes()), error: null };
  } catch (error) {
    if (!(error instanceof DiscountError)) throw error;
    return { codes: [], truncated: false, error: error.message };
  }
}

/** What keeps the banner out of the shop, or null while it shows. */
function hiddenBecause(
  blocker: string | null,
  codes: DiscountCode[],
  id: string,
  error: string | null,
) {
  if (blocker) return blocker;
  if (error) return "Stripe cannot say whether the code works.";
  const code = codes.find((entry) => entry.id === id);
  if (!code) return "The selected code does not exist in Stripe.";
  if (code.usable) return null;
  return code.status === "active"
    ? `${code.code} is limited to one customer.`
    : `${code.code} is ${statusLabels[code.status].toLowerCase()}.`;
}

export default async function AdminDiscountsPage() {
  await requireAdmin();
  const [settings, { codes, truncated, error }] = await Promise.all([
    loadSettings(),
    readCodes(),
  ]);
  const { promoBanner, promoText, promoCode, promotionCodes } = settings;
  const hidden = hiddenBecause(
    bannerBlocker(settings),
    codes,
    promoCode,
    error,
  );
  const choices = codes
    .filter((code) => code.usable || code.id === promoCode)
    .map((code) => ({
      id: code.id,
      label: `${code.code} · ${code.discount}${code.usable ? "" : ` (${statusLabels[code.status].toLowerCase()})`}`,
    }));
  // A stored code Stripe did not list stays selectable, so saving keeps it.
  if (promoCode && !choices.some((choice) => choice.id === promoCode))
    choices.push({ id: promoCode, label: "Current code (not listed)" });

  return (
    <main className="space-y-10">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Discounts</h1>
        <p className="text-ink-mute">
          Discount codes live in Stripe. The quantity discount is under{" "}
          <Link href="/admin/settings" className="underline">
            Settings
          </Link>
          .
        </p>
      </header>

      <div
        className={`max-w-2xl rounded-md border p-4 text-sm ${
          !promotionCodes && codes.some((code) => code.usable)
            ? "border-danger"
            : "border-line"
        }`}
      >
        <p className="font-medium">
          Discount codes are {promotionCodes ? "on" : "off"} at checkout.
        </p>
        <p className="text-ink-mute">
          {promotionCodes
            ? "Customers can enter a code on the Stripe payment page. "
            : "Customers cannot enter any code. "}
          <Link href="/admin/settings" className="underline">
            {promotionCodes ? "Change in Settings" : "Switch on in Settings"}
          </Link>
        </p>
      </div>

      <section className="space-y-4" aria-labelledby="codes-title">
        <h2 id="codes-title" className="text-lg font-semibold">
          Codes
        </h2>
        {error ? (
          <p role="alert" className="max-w-2xl rounded-md bg-surface p-4 text-sm">
            {error}
          </p>
        ) : codes.length === 0 ? (
          <p className="text-ink-mute">No codes yet.</p>
        ) : (
          <ul className="border-t border-line">
            {codes.map((code) => (
              <li
                key={code.id}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line py-3 text-sm"
              >
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-mono text-md font-semibold break-all">
                      {code.code}
                    </span>
                    <span>{code.discount}</span>
                    <span
                      className={`rounded-pill border px-2 text-xs font-medium ${
                        code.status === "active"
                          ? "border-ink text-ink"
                          : "border-line text-ink-mute"
                      }`}
                    >
                      {statusLabels[code.status]}
                    </span>
                  </p>
                  <p className="text-ink-mute tabular-nums">
                    {[
                      `${code.timesRedeemed} / ${code.maxRedemptions ?? "∞"} redeemed`,
                      code.expiresAt
                        ? `expires ${day.format(code.expiresAt * 1000)}`
                        : "no expiry",
                      code.firstOrder === "shop" &&
                        "first order only, entered in the cart",
                      code.firstOrder === "stripe" &&
                        "first order only: not enforced",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                {(code.canActivate || code.canDeactivate) && (
                  <DiscountToggle
                    id={code.id}
                    code={code.code}
                    activate={code.canActivate}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {truncated && (
          <p className="text-sm text-ink-mute">
            Only the newest {codes.length} codes are shown. See the rest in the
            Stripe dashboard.
          </p>
        )}
      </section>

      <section className="space-y-4" aria-labelledby="new-title">
        <h2 id="new-title" className="text-lg font-semibold">
          New code
        </h2>
        <DiscountForm />
      </section>

      <section className="space-y-4" aria-labelledby="banner-title">
        <h2 id="banner-title" className="text-lg font-semibold">
          Promo banner
        </h2>
        <p className="max-w-2xl text-sm text-ink-mute">
          {hidden ? `Not shown in the shop: ${hidden}` : "Shown in the shop."}
        </p>
        <PromoBannerForm
          initial={{ promoBanner, promoText, promoCode }}
          codes={choices}
        />
      </section>
    </main>
  );
}
