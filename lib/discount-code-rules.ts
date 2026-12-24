// Pure rules for discount codes (Stripe promotion codes) and the promo banner.
// No `@/` imports, so the tests load this file directly.
import type Stripe from "stripe";
import { priceText } from "../components/price-text.ts";
import { minimumCharge } from "./discount-rules.ts";
import { addDays, parseDay, startOfDay } from "./report-period.ts";
import { checkoutOpen, type Settings } from "./settings-rules.ts";

export const codeLimits = { min: 3, max: 30, redemptions: 1_000_000 };

const codePattern = new RegExp(`^[A-Z0-9-]{${codeLimits.min},${codeLimits.max}}$`);
// A first-order code is a coupon without a promotion code: customers cannot
// type a coupon on Stripe's page, so only the shop can apply it. Its name is
// part of its id, which keeps the name unique and makes it quick to find.
export const firstOrderPrefix = "first-order-";
export const firstOrderId = (code: string) => `${firstOrderPrefix}${code}`;
export const isCode = (code: string) => codePattern.test(code);
/** Ids of the two kinds of codes. */
export const codeIdPattern = new RegExp(
  `^(promo_[A-Za-z0-9]{1,100}|${firstOrderPrefix}[A-Z0-9-]{${codeLimits.min},${codeLimits.max}})$`,
);

export const isFirstOrderCoupon = (coupon: {
  metadata: Record<string, string> | null;
}) => coupon.metadata?.kind === "first_order";

const requestPattern = /^[A-Za-z0-9-]{16,64}$/;
/** Stripe accepts coupon dates up to five years ahead. */
const maxAhead = 5 * 365 * 24 * 60 * 60;

export const normalizeCode = (raw: unknown) =>
  typeof raw === "string" ? raw.trim().toUpperCase() : "";

export type CodeInput = {
  code: string;
  percent: number;
  /** Unix seconds, or null for a code without expiry. */
  expiresAt: number | null;
  maxRedemptions: number | null;
  firstOrderOnly: boolean;
  /** Same value for repeats of one submit, so Stripe creates it only once. */
  requestId: string;
};

export type CodeInputResult =
  | { ok: true; value: CodeInput }
  | { ok: false; error: string; fields: Record<string, string> };

const blank = (value: unknown) =>
  value === undefined || value === null || value === "";

/** A whole number from a form field (text) or a JSON number, else NaN. */
function integer(value: unknown) {
  if (typeof value === "number") return Number.isInteger(value) ? value : NaN;
  return typeof value === "string" && /^\d{1,9}$/.test(value.trim())
    ? Number(value)
    : NaN;
}

/** The last second of a Berlin calendar day, or null if that is no day. */
function endOfDay(text: unknown) {
  const day = typeof text === "string" ? parseDay(text) : null;
  return day ? startOfDay(addDays(day, 1)).getTime() / 1000 - 1 : null;
}

export function validateCodeInput(
  body: Record<string, unknown>,
  now = new Date(),
): CodeInputResult {
  const fields: Record<string, string> = {};
  const code = normalizeCode(body.code);
  if (!codePattern.test(code))
    fields.code = `Use ${codeLimits.min} to ${codeLimits.max} letters, digits or hyphens.`;

  const percent = integer(body.percent);
  if (!(percent >= 1 && percent <= 100))
    fields.percent = "Enter a whole number from 1 to 100.";

  let expiresAt: number | null = null;
  if (!blank(body.expiresOn)) {
    expiresAt = endOfDay(body.expiresOn);
    const nowSeconds = now.getTime() / 1000;
    if (
      expiresAt === null ||
      expiresAt <= nowSeconds ||
      expiresAt > nowSeconds + maxAhead
    )
      fields.expiresOn = "Choose today or a later day, at most five years ahead.";
  }

  let maxRedemptions: number | null = null;
  if (!blank(body.maxRedemptions)) {
    maxRedemptions = integer(body.maxRedemptions);
    if (!(maxRedemptions >= 1 && maxRedemptions <= codeLimits.redemptions))
      fields.maxRedemptions = `Enter a whole number from 1 to ${codeLimits.redemptions}, or leave it empty.`;
  }

  if (typeof body.firstOrderOnly !== "boolean")
    fields.firstOrderOnly = "First order only must be true or false.";
  if (
    typeof body.requestId !== "string" ||
    !requestPattern.test(body.requestId)
  )
    fields.requestId = "Reload the page and try again.";

  const errors = Object.values(fields);
  if (errors.length) return { ok: false, error: errors[0], fields };
  return {
    ok: true,
    value: {
      code,
      percent,
      expiresAt,
      maxRedemptions,
      firstOrderOnly: body.firstOrderOnly as boolean,
      requestId: body.requestId as string,
    },
  };
}

export type CodeStatus = "active" | "off" | "expired" | "used_up";

export const statusLabels: Record<CodeStatus, string> = {
  active: "Active",
  off: "Off",
  expired: "Expired",
  used_up: "Used up",
};

export type DiscountCode = {
  id: string;
  code: string;
  /** "50% off" or, for codes made in the dashboard, "€5.00 off". */
  discount: string;
  /**
   * "shop": the shop checks it. "stripe": a promotion code with Stripe's own
   * restriction, which does not hold in this shop's checkout.
   */
  firstOrder: "shop" | "stripe" | null;
  timesRedeemed: number;
  maxRedemptions: number | null;
  /** Unix seconds: the earlier end of the code and its coupon. */
  expiresAt: number | null;
  status: CodeStatus;
  canActivate: boolean;
  canDeactivate: boolean;
  /** Active and open to every customer, so it may be advertised. */
  usable: boolean;
};

const reached = (count: number, limit: number | null | undefined) =>
  Boolean(limit) && count >= limit!;

function discountLabel(coupon: Stripe.Coupon | null) {
  if (coupon?.percent_off) return `${coupon.percent_off}% off`;
  if (!coupon?.amount_off) return "Unknown";
  return coupon.currency === "eur"
    ? `${priceText(coupon.amount_off)} off`
    : `${(coupon.amount_off / 100).toFixed(2)} ${coupon.currency?.toUpperCase()} off`;
}

/** What the admin and the banner need to know. Expects the coupon expanded. */
export function toDiscountCode(
  source: Stripe.PromotionCode,
  now = new Date(),
): DiscountCode {
  const expanded = source.promotion?.coupon;
  const coupon = typeof expanded === "object" ? expanded : null;
  const ends = [source.expires_at, coupon?.redeem_by].filter(
    (end): end is number => typeof end === "number",
  );
  const expiresAt = ends.length ? Math.min(...ends) : null;
  const usedUp =
    reached(source.times_redeemed, source.max_redemptions) ||
    reached(coupon?.times_redeemed ?? 0, coupon?.max_redemptions);
  const status: CodeStatus = usedUp
    ? "used_up"
    : expiresAt !== null && expiresAt <= now.getTime() / 1000
      ? "expired"
      : source.active && coupon?.valid !== false
        ? "active"
        : "off";
  return {
    id: source.id,
    code: source.code,
    discount: discountLabel(coupon),
    firstOrder: source.restrictions?.first_time_transaction ? "stripe" : null,
    timesRedeemed: source.times_redeemed,
    maxRedemptions: source.max_redemptions,
    expiresAt,
    status,
    // Stripe only switches a code on again while its coupon is still valid.
    canActivate: status === "off" && coupon?.valid === true,
    canDeactivate: status === "active",
    usable: status === "active" && !source.customer,
  };
}

/** A first-order coupon in the shape of the list. */
export function couponToDiscountCode(
  coupon: Stripe.Coupon,
  now = new Date(),
): DiscountCode {
  const switchedOn = coupon.metadata?.active !== "false";
  const status: CodeStatus = reached(
    coupon.times_redeemed,
    coupon.max_redemptions,
  )
    ? "used_up"
    : coupon.redeem_by !== null && coupon.redeem_by <= now.getTime() / 1000
      ? "expired"
      : switchedOn && coupon.valid
        ? "active"
        : "off";
  return {
    id: coupon.id,
    code: coupon.metadata?.code ?? coupon.id,
    discount: discountLabel(coupon),
    firstOrder: "shop",
    timesRedeemed: coupon.times_redeemed,
    maxRedemptions: coupon.max_redemptions,
    expiresAt: coupon.redeem_by,
    status,
    canActivate: status === "off" && coupon.valid,
    canDeactivate: status === "active",
    usable: status === "active",
  };
}

/**
 * The discount of a first-order code on the prices of a checkout. Each price is
 * reduced and rounded on its own, so however Stripe rounds the percentage, it
 * takes off at least this much and never charges more than shown.
 */
export function priceWithCode(prices: readonly number[], percent: number) {
  const sum = prices.reduce((total, price) => total + price, 0);
  const discount = prices.reduce(
    (total, price) => total + Math.floor((price * percent) / 100),
    0,
  );
  const total = sum - discount;
  return { discount, total, tooSmall: total > 0 && total < minimumCharge };
}

type SessionLike = {
  id: string;
  status: string | null;
  metadata: Record<string, string> | null;
};

/**
 * What the recent Checkout Sessions of one customer mean for a new first-order
 * discount: whether one was already completed, and which open ones still hold
 * the discount and have to be expired.
 */
export function openSessions(
  sessions: readonly SessionLike[],
  userId: string,
  source: string,
) {
  const mine = sessions.filter(
    ({ metadata }) =>
      metadata?.source === source && metadata.user_id === userId,
  );
  return {
    ordered: mine.some(({ status }) => status === "complete"),
    expire: mine
      .filter(
        ({ status, metadata }) => status === "open" && metadata?.discount_code,
      )
      .map(({ id }) => id),
  };
}

export const tooSmallMessage =
  "With this code less than €0.50 would remain, which cannot be charged. Add another scene or remove the code.";
export const unknownCodeMessage =
  "This code is unknown or no longer valid. The field takes first-order codes; other codes are entered on the payment page.";

/** Why the settings keep the banner off, or null if only Stripe can. */
export function bannerBlocker(settings: Settings) {
  if (!settings.promoBanner) return "The banner is switched off.";
  if (!settings.promoText.trim()) return "There is no banner text.";
  if (!settings.promoCode) return "No code is selected.";
  if (!settings.promotionCodes)
    return "The “Discount codes” setting is off, so customers cannot enter a code.";
  if (!checkoutOpen(settings))
    return "Checkout is closed (maintenance mode or checkout switched off).";
  return null;
}

/** The banner text of the shop, or null. `usable` is Stripe's answer. */
export function shopBanner(settings: Settings, usable: boolean) {
  return usable && !bannerBlocker(settings) ? settings.promoText.trim() : null;
}
