// How the shop handles VAT, chosen by SHOP_TAX_MODE: "stripe" lets Stripe Tax
// calculate it, "none" charges none (small-business rule). Relative .ts imports
// only, so the tests load this file directly.
import { sellerTaxNote } from "./seller.ts";

type Env = Record<string, string | undefined>;

export type TaxMode = "stripe" | "none";

/** Undefined for an unknown value: the checkout must not guess. */
export function taxMode(env: Env): TaxMode | undefined {
  const value = env.SHOP_TAX_MODE?.trim() || "stripe";
  return value === "stripe" || value === "none" ? value : undefined;
}

/** The tax parts of a Checkout Session and of each of its prices. */
export function checkoutTax(mode: TaxMode) {
  return mode === "stripe"
    ? {
        automaticTax: { enabled: true },
        priceTax: { tax_behavior: "inclusive" as const },
      }
    : { automaticTax: { enabled: false }, priceTax: {} };
}

/** What stands next to a price. An unknown mode displays like "stripe". */
export function priceNote(env: Env) {
  return taxMode(env) === "none" ? sellerTaxNote(env) : "incl. VAT";
}

/** For the health page. Never repeats an unknown value. */
export function taxStatus(env: Env) {
  const mode = taxMode(env);
  if (!mode)
    return {
      status: "error" as const,
      detail: "SHOP_TAX_MODE is neither stripe nor none, checkout is refused",
    };
  if (mode === "stripe")
    return { status: "ok" as const, detail: "stripe · Stripe Tax calculates the VAT" };
  return sellerTaxNote(env)
    ? { status: "ok" as const, detail: "none · No VAT is charged" }
    : {
        status: "error" as const,
        detail: "none · No VAT is charged, but SELLER_TAX_NOTE is empty",
      };
}
