// Pure rules for the admin order management: list filter, links, guards and
// input parsing. No `@/` imports, so the tests load this file directly.
import type { OrderStatus, Prisma } from "@prisma/client";
import {
  anonymizedDomain,
  parsePage,
  parseSearch,
} from "./customer-rules.ts";
import {
  downloadableWhere,
  hasDownloads,
  statusLabels,
} from "./order-status.ts";
import { isEmail, maxLengths } from "./withdrawal-rules.ts";
import { isVoidTestOrder, type StripeEnv } from "./stripe-mode.ts";
import { addDays, dayString, parseDay, startOfDay } from "./report-period.ts";

/** Value of the country filter for orders without a country. */
export const unknownCountry = "unknown";
export const maxNoteLength = 2000;

export type OrderFilter = {
  q: string;
  status: OrderStatus | null;
  /** Two letter code, `unknownCountry`, or null for all. */
  country: string | null;
  /** First and last Berlin day, inclusive, as YYYY-MM-DD. Null is open. */
  from: string | null;
  to: string | null;
  mail: "unsent" | null;
};

type Param = string | string[] | undefined;
export type OrderParams = Partial<
  Record<keyof OrderFilter | "page", Param>
>;

const first = (value: Param) => (Array.isArray(value) ? value[0] : value);

function parseStatus(value: Param) {
  const text = first(value) ?? "";
  return Object.hasOwn(statusLabels, text) ? (text as OrderStatus) : null;
}

function parseCountry(value: Param) {
  const text = first(value) ?? "";
  if (text === unknownCountry) return unknownCountry;
  return /^[A-Za-z]{2}$/.test(text) ? text.toUpperCase() : null;
}

function parseDate(value: Param) {
  const day = parseDay(first(value));
  return day ? dayString(day) : null;
}

/** Reads the list state from the URL. Invalid values are ignored. */
export function parseOrderFilter(params: OrderParams) {
  const q = parseSearch(params.q);
  let from = parseDate(params.from);
  let to = parseDate(params.to);
  if (from && to && from > to) from = to = null;
  const filter: OrderFilter = {
    // Postgres rejects null bytes in text.
    q: q.includes("\0") ? "" : q,
    status: parseStatus(params.status),
    country: parseCountry(params.country),
    from,
    to,
    mail: first(params.mail) === "unsent" ? "unsent" : null,
  };
  return { filter, page: parsePage(params.page) };
}

export function isFiltered(filter: OrderFilter) {
  return Object.values(filter).some(Boolean);
}

/**
 * Downloadable orders whose confirmation mail never went out, but still can:
 * an anonymized customer has no address left.
 */
export function unsentMailWhere(env: StripeEnv = process.env) {
  return {
    ...downloadableWhere(env),
    mailedAt: null,
    // In AND, because the test order filter of a live shop is a NOT already.
    AND: [
      {
        NOT: {
          email: {
            endsWith: `@${anonymizedDomain}`,
            mode: "insensitive" as const,
          },
        },
      },
      // A custom order without its delivery has no download mail to send yet.
      {
        NOT: {
          customOrder: { is: { status: { not: "DELIVERED" as const } } },
        },
      },
    ],
  } satisfies Prisma.OrderWhereInput;
}

export function buildOrderWhere(filter: OrderFilter): Prisma.OrderWhereInput {
  const parts: Prisma.OrderWhereInput[] = [];
  const { q, status, country, from, to, mail } = filter;
  if (q)
    parts.push({
      OR: [
        // Prisma passes LIKE wildcards through, so they are escaped here.
        {
          email: {
            contains: q.replace(/[\\%_]/g, "\\$&"),
            mode: "insensitive",
          },
        },
        { id: q },
        { stripeSessionId: q },
        { paymentIntentId: q },
      ],
    });
  if (status) parts.push({ status });
  if (country)
    parts.push({ country: country === unknownCountry ? null : country });
  const fromDay = parseDay(from);
  const toDay = parseDay(to);
  if (fromDay || toDay)
    parts.push({
      createdAt: {
        ...(fromDay && { gte: startOfDay(fromDay) }),
        ...(toDay && { lt: startOfDay(addDays(toDay, 1)) }),
      },
    });
  if (mail) parts.push(unsentMailWhere());
  return parts.length ? { AND: parts } : {};
}

export function orderListHref(filter: OrderFilter, page: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filter))
    if (value) params.set(key, value);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/admin/orders?${text}` : "/admin/orders";
}

const countryNames = new Intl.DisplayNames("en", { type: "region" });

export function countryLabel(code: string | null) {
  if (!code) return "Unknown";
  try {
    return `${countryNames.of(code) ?? code} (${code})`;
  } catch {
    return code;
  }
}

/** The payment in the Stripe dashboard, in test mode for test sessions. */
export function stripePaymentUrl(
  stripeSessionId: string,
  paymentIntentId: string | null,
) {
  if (!paymentIntentId) return null;
  const mode = stripeSessionId.startsWith("cs_test_") ? "test/" : "";
  return `https://dashboard.stripe.com/${mode}payments/${encodeURIComponent(paymentIntentId)}`;
}

const idPattern = /^[A-Za-z0-9_-]{1,64}$/;
const orderPath = /^\/api\/admin\/orders\/([A-Za-z0-9_-]{1,64})(?:\/|$)/;

export function isOrderId(id: string) {
  return idPattern.test(id);
}

/** The order id in /api/admin/orders/<id>/..., or null if malformed. */
export function orderIdFromPath(pathname: string) {
  return orderPath.exec(pathname)?.[1] ?? null;
}

type DownloadOrder = { status: OrderStatus; stripeSessionId: string };

/** Why no download links may be created for the order, or null. */
export function paidBlocker(
  order: DownloadOrder,
  env: StripeEnv = process.env,
) {
  if (!hasDownloads(order.status))
    return "Only paid or partially refunded orders have downloads.";
  return isVoidTestOrder(order.stripeSessionId, env)
    ? "A test mode order has no downloads while the shop takes live payments."
    : null;
}

export const openCustomBlocker =
  "This custom order is not delivered yet, so it has no download links.";

export function isAnonymizedAddress(email: string) {
  return email.toLowerCase().endsWith(`@${anonymizedDomain}`);
}

/** Why no order mail may be sent, or null. */
export function mailBlocker(
  order: DownloadOrder & { email: string },
  env: StripeEnv = process.env,
) {
  const unpaid = paidBlocker(order, env);
  if (unpaid) return unpaid;
  return isAnonymizedAddress(order.email)
    ? "The email address is anonymized."
    : null;
}

/** Why the order's email address may not be changed, or null. */
export function changeEmailBlocker(
  order: DownloadOrder & { email: string; userId: string | null },
  env: StripeEnv = process.env,
) {
  return (
    mailBlocker(order, env) ??
    (order.userId
      ? "The order belongs to an account, so its email address cannot be changed."
      : null)
  );
}

/** The body of an address correction. The result is in lower case. */
export function parseEmailChange(
  body: { email?: unknown; confirmed?: unknown },
  current: string,
): { ok: true; value: string } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false as const, error });
  const value =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (
    value.length > maxLengths.email ||
    value.includes("\0") ||
    !isEmail(value) ||
    isAnonymizedAddress(value)
  )
    return fail("Enter one valid email address.");
  if (value === current.toLowerCase())
    return fail("The order already has this email address.");
  if (body.confirmed !== true)
    return fail("Confirm that you checked that this person is the buyer.");
  return { ok: true, value };
}

export function parseNote(
  value: unknown,
): { ok: true; value: string | null } | { ok: false } {
  if (typeof value !== "string" || value.includes("\0")) return { ok: false };
  const text = value.replace(/\r\n?/g, "\n").trim();
  if (text.length > maxNoteLength) return { ok: false };
  return { ok: true, value: text || null };
}
