/**
 * The one place that derives the Stripe mode from STRIPE_SECRET_KEY. A live
 * key moves real money, so it also needs STRIPE_LIVE_MODE, a production build
 * and a public https shop URL. Nothing here returns parts of the key.
 *
 * No imports besides types, so the tests can load this file directly.
 */
import type { Prisma } from "@prisma/client";

export type StripeEnv = Record<string, string | undefined>;
export type StripeMode = "missing" | "test" | "live" | "invalid";

/** Classifies a Stripe secret key by its prefix only. */
export function stripeKeyMode(key: string | undefined): StripeMode {
  if (!key) return "missing";
  if (/^(?:sk|rk)_test_/.test(key)) return "test";
  if (/^(?:sk|rk)_live_/.test(key)) return "live";
  return "invalid";
}

/** True for an https URL that is not this machine. */
function isPublicHttps(url: string | undefined) {
  let parsed: URL;
  try {
    parsed = new URL(url ?? "");
  } catch {
    return false;
  }
  const host = parsed.hostname.replace(/\.$/, "");
  return (
    parsed.protocol === "https:" &&
    host !== "localhost" &&
    !host.endsWith(".localhost") &&
    !/^127(\.\d+){3}$/.test(host) &&
    host !== "0.0.0.0" &&
    // Loopback, unspecified and IPv4-mapped IPv6 addresses.
    !host.startsWith("[::")
  );
}

export type ShopStripe = {
  keyMode: StripeMode;
  switchOn: boolean;
  /** The mode the shop sells in, or null while it must not use the key. */
  mode: "test" | "live" | null;
  /** Why the key must not be used. Safe to log and to show to the admin. */
  problems: string[];
};

export function shopStripe(env: StripeEnv): ShopStripe {
  const keyMode = stripeKeyMode(env.STRIPE_SECRET_KEY);
  const value = env.STRIPE_LIVE_MODE?.trim() ?? "";
  const switchOn = value === "true";
  const problems: string[] = [];
  // A typo must not leave production selling against test payments.
  if (!["", "false", "true"].includes(value))
    problems.push("STRIPE_LIVE_MODE must be true or false.");
  if (keyMode === "missing") problems.push("STRIPE_SECRET_KEY is missing.");
  if (keyMode === "invalid")
    problems.push("STRIPE_SECRET_KEY has an unexpected format.");
  if (keyMode === "test" && switchOn)
    problems.push("STRIPE_LIVE_MODE is true, but the key is a test key.");
  if (keyMode === "live") {
    if (!switchOn)
      problems.push("The key is a live key, but STRIPE_LIVE_MODE is not true.");
    if (env.NODE_ENV !== "production")
      problems.push("The key is a live key, but NODE_ENV is not production.");
    if (!isPublicHttps(env.BETTER_AUTH_URL))
      problems.push(
        "The key is a live key, but BETTER_AUTH_URL is not a public https address.",
      );
  }
  const usable =
    !problems.length && (keyMode === "test" || keyMode === "live");
  return { keyMode, switchOn, mode: usable ? keyMode : null, problems };
}

/** Line of the admin health page. */
export function paymentStatus(env: StripeEnv) {
  const { mode, switchOn, problems } = shopStripe(env);
  const flag = `STRIPE_LIVE_MODE is ${switchOn ? "on" : "off"}`;
  if (mode)
    return {
      status: "ok" as const,
      detail: `${mode === "live" ? "Live" : "Test"} mode · ${flag}`,
    };
  return {
    status: "error" as const,
    detail: `Checkout is unavailable. ${problems.join(" ")} (${flag})`,
  };
}

/**
 * What the webhook does with a signed event. "process": apply it. "ignore":
 * acknowledge it, no money moved. "retry": real money may have moved or the
 * shop is misconfigured, so Stripe has to send the event again.
 */
export function webhookAction(
  env: StripeEnv,
  livemode: boolean,
): "process" | "ignore" | "retry" {
  const { mode, keyMode } = shopStripe(env);
  if (mode === (livemode ? "live" : "test")) return "process";
  return !livemode && keyMode === "live" ? "ignore" : "retry";
}

export function isTestSession(stripeSessionId: string) {
  return stripeSessionId.startsWith("cs_test_");
}

/** A session id of the success page URL that fits the mode of the key. */
export function isSuccessSessionId(
  value: unknown,
  env: StripeEnv,
): value is string {
  const prefix =
    stripeKeyMode(env.STRIPE_SECRET_KEY) === "live" ? "cs_live_" : "cs_test_";
  return (
    typeof value === "string" &&
    value.startsWith(prefix) &&
    /^[a-z0-9_]{1,200}$/i.test(value.slice(prefix.length))
  );
}

/**
 * True for an order paid with a test card while the key is live: it is no
 * revenue and gives no downloads.
 */
export function isVoidTestOrder(stripeSessionId: string, env: StripeEnv) {
  return (
    stripeKeyMode(env.STRIPE_SECRET_KEY) === "live" &&
    isTestSession(stripeSessionId)
  );
}

/**
 * Restricts an order query to the orders that count as revenue and may be
 * downloaded: with a live key, test orders do neither. This follows the key
 * alone, so that closing the switch does not bring them back.
 */
export function revenueWhere(env: StripeEnv) {
  // Only `NOT`, so that it can be spread into a query for one session id.
  const where =
    stripeKeyMode(env.STRIPE_SECRET_KEY) === "live"
      ? // Prisma passes LIKE wildcards through, so they are escaped here.
        { NOT: { stripeSessionId: { startsWith: "cs\\_test\\_" } } }
      : {};
  return where satisfies Prisma.OrderWhereInput;
}

/**
 * The events of the past week that were refused and not applied since. Live
 * ones come first, because only those stand for a waiting paid order.
 */
export function refusedEventQuery(now = new Date()) {
  return {
    where: {
      processedAt: null,
      refusedLivemode: { not: null },
      createdAt: { gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) },
    },
    orderBy: [{ refusedLivemode: "desc" }, { createdAt: "desc" }],
  } satisfies Prisma.StripeEventFindFirstArgs;
}

/** Why the key cannot reach the payment of this order, or null. */
export function otherModeBlocker(stripeSessionId: string, env: StripeEnv) {
  const live = stripeKeyMode(env.STRIPE_SECRET_KEY) === "live";
  if (isTestSession(stripeSessionId))
    return live ? "This order was paid in Stripe test mode." : null;
  return !live && stripeSessionId.startsWith("cs_live_")
    ? "This order was paid in Stripe live mode."
    : null;
}
