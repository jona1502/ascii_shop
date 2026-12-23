// Rules of the shop's download route. No `@/` imports, so the tests load this
// file directly.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { OrderStatus } from "@prisma/client";
import { isAnonymizedAddress } from "./order-admin-rules.ts";
import { canDownload } from "./order-status.ts";
import type { StripeEnv } from "./stripe-mode.ts";

/**
 * Downloads per link, so per file. Generous on purpose: an interrupted 4K
 * download may start over several times and mail scanners open links with
 * ordinary GET requests. New links start at zero.
 */
export const maxDownloadsPerLink = 50;
/**
 * Lifetime of the storage address behind a link. A browser may resume a
 * download on that address, so it is not shorter than this.
 */
export const storageUrlSeconds = 10 * 60;
/** Download records are deleted after this, long enough for a card dispute. */
export const eventRetentionDays = 180;

const tokenPattern = /^([A-Za-z0-9_-]{1,64})\.([A-Za-z0-9_-]{43})$/;

// The prefix separates this use of the secret from all others.
function hmac(prefix: string, value: string, secret: string) {
  return createHmac("sha256", secret).update(prefix).update(value);
}

const signature = (linkId: string, secret: string) =>
  hmac("ascii-shop-download:", linkId, secret).digest("base64url");

/**
 * The last part of a download address: the link id and its signature. It is
 * derived, not stored, so a copy of the database holds no working links, and
 * the same link always gives the same address. A new secret ends all links.
 */
export function downloadToken(linkId: string, secret: string) {
  return `${linkId}.${signature(linkId, secret)}`;
}

/** The link id of a token with a valid signature, or null. */
export function linkIdFromToken(token: string, secret: string) {
  const match = tokenPattern.exec(token);
  if (!match) return null;
  const [, linkId, given] = match;
  // Compared as text: decoding would accept several spellings of one value.
  const actual = Buffer.from(given);
  const expected = Buffer.from(signature(linkId, secret));
  return actual.length === expected.length && timingSafeEqual(actual, expected)
    ? linkId
    : null;
}

export function downloadUrl(shopUrl: string, linkId: string, secret: string) {
  return new URL(`/download/${downloadToken(linkId, secret)}`, shopUrl).href;
}

const speculativeHeaders = ["sec-purpose", "purpose", "x-purpose", "x-moz"];

/**
 * A browser or chat fetching a link ahead of a click. Mail scanners that do
 * not say so cannot be told apart from the customer.
 */
export function isSpeculative(headers: Headers) {
  return (
    headers.has("next-router-prefetch") ||
    speculativeHeaders.some((name) =>
      /prefetch|prerender|preview/i.test(headers.get(name) ?? ""),
    )
  );
}

export type Refusal = "forbidden" | "revoked" | "expired" | "limit";

/**
 * Why a link may not be used, or null. "expired" comes after the reasons the
 * visitor is not told about, because it is the only one that is named.
 */
export function refusalOf(
  link: { expiresAt: Date; revokedAt: Date | null; useCount: number },
  order: { status: OrderStatus; stripeSessionId: string },
  now: Date,
  env: StripeEnv = process.env,
): Refusal | null {
  if (!canDownload(order, env)) return "forbidden";
  if (link.revokedAt) return "revoked";
  if (link.expiresAt <= now) return "expired";
  return link.useCount >= maxDownloadsPerLink ? "limit" : null;
}

export function ipHash(ip: string | null, secret: string) {
  return ip
    ? hmac("ascii-shop-download-ip:", ip, secret).digest("hex")
    : null;
}

/**
 * The id of the record of a refusal: the same within an hour, so that the
 * primary key drops repeats, even parallel ones. A redirect has no fixed id,
 * every one is recorded.
 */
export function refusalEventId(
  linkId: string,
  result: "redirected" | Refusal,
  now: Date,
) {
  if (result === "redirected") return undefined;
  return `${linkId}:${result}:${now.toISOString().slice(0, 13)}`;
}

/** The IP hash of a record: none for an anonymized customer. */
export function eventIpHash(ip: string | null, email: string, secret: string) {
  return isAnonymizedAddress(email) ? null : ipHash(ip, secret);
}

/** Records created before this instant are past the retention. */
export function eventCutoff(now: Date) {
  return new Date(now.getTime() - eventRetentionDays * 24 * 60 * 60 * 1000);
}

/**
 * One row per file of an order for the admin: every file that ever had a link
 * or a download, with the download count and the usable link, if there is one.
 */
export function downloadRows({
  linked,
  counts,
  active,
}: {
  linked: string[];
  counts: { file: string; count: number; lastAt: Date | null }[];
  active: { file: string; url: string; expiresAt: Date }[];
}) {
  const files = new Set([...linked, ...counts.map((entry) => entry.file)]);
  return [...files].sort().map((file) => {
    const counted = counts.find((entry) => entry.file === file);
    const link = active.find((entry) => entry.file === file);
    return {
      file,
      count: counted?.count ?? 0,
      lastAt: counted?.lastAt ?? null,
      url: link?.url ?? null,
      expiresAt: link?.expiresAt ?? null,
    };
  });
}
