/** Rules for the cookieless page view statistics. No app imports. */
import { createHmac } from "node:crypto";
import { campaignName } from "./campaign-rules.ts";

export const RETENTION_MONTHS = 25;
/** Views per client network and day; anything above is not recorded. */
export const MAX_VIEWS_PER_NETWORK_PER_DAY = 1000;
export const MAX_PATH_LENGTH = 200;
export const MAX_BODY_BYTES = 1024;

export type TrackedPath = {
  path: string;
  productSlug: string | null;
  categorySlug: string | null;
};

/** The public pages besides categories and products. Nothing else is counted. */
const pages = new Set([
  "/",
  "/cart",
  "/install",
  "/help",
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/imprint",
  "/custom",
  "/privacy",
  "/terms",
  "/withdrawal",
  "/checkout/success",
]);
const slugPage = /^\/(category|product)\/([a-z0-9_-]{1,64})$/;

/**
 * Normalises a path sent by the browser: query, hash and a trailing slash are
 * dropped. Returns null for everything that is not a public page, so admin,
 * account and API paths can never be recorded.
 */
export function normalisePath(input: unknown): TrackedPath | null {
  if (typeof input !== "string" || input.length > MAX_PATH_LENGTH) return null;
  if (!input.startsWith("/")) return null;
  let path = input.split(/[?#]/, 1)[0];
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  if (pages.has(path)) return { path, productSlug: null, categorySlug: null };
  const match = slugPage.exec(path);
  if (!match) return null;
  const [, kind, slug] = match;
  return {
    path,
    productSlug: kind === "product" ? slug : null,
    categorySlug: kind === "category" ? slug : null,
  };
}

/** A variant is counted for its primary scene, whose page shows it. */
export function productView(product: { slug: string; variantOf?: string }) {
  const productSlug = product.variantOf ?? product.slug;
  return { path: `/product/${productSlug}`, productSlug };
}

const botAgent =
  /bot|crawl|spider|slurp|headless|lighthouse|preview|inspectiontool|facebookexternalhit|curl|wget|python|httpclient|http-client|okhttp|axios|node-fetch|undici|^node|java\/|libwww|scrapy|phantomjs|puppeteer|playwright|selenium|pingdom|uptime|monitor/i;

/** Bots, scripts and requests without a user agent are not counted. */
export function isBotUserAgent(userAgent: string | null | undefined) {
  return !userAgent?.trim() || botAgent.test(userAgent);
}

/** Do Not Track or Global Privacy Control. */
export function isOptedOut(headers: Headers) {
  return headers.get("dnt") === "1" || headers.get("sec-gpc") === "1";
}

/**
 * The campaign name a checkout may count, taken from its request body. Null
 * while counting is off and for browsers that opted out.
 */
export function checkoutCampaign(
  enabled: boolean,
  headers: Headers,
  body: unknown,
) {
  if (!enabled || isOptedOut(headers)) return null;
  return campaignName((body as { channel?: unknown } | null)?.channel);
}

const berlinDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The Berlin calendar day as YYYY-MM-DD. */
export function berlinDay(date: Date) {
  const parts = Object.fromEntries(
    berlinDate.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Pseudonym of a visitor for one day: without the salt of that day it cannot
 * be recomputed from an IP address and user agent.
 */
export function visitorHash(
  salt: string,
  ip: string | null,
  userAgent: string,
) {
  return createHmac("sha256", salt)
    .update(`${ip ?? ""}\n${userAgent}`)
    .digest("hex");
}

/**
 * Start of the hour. Exact times could be matched with orders or sign-ins,
 * which would tie a visitor hash to a customer.
 */
export function hourOf(date: Date) {
  const hour = new Date(date);
  hour.setUTCMinutes(0, 0, 0);
  return hour;
}

/**
 * What the daily cap counts by: the IPv4 address, or the /64 network of an
 * IPv6 address, since one client can use every address in it.
 */
export function networkOf(ip: string) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.toLowerCase().split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const zeros = Array<string>(Math.max(0, 8 - start.length - end.length)).fill("0");
  return [...start, ...zeros, ...end]
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":");
}

/** Views created before this instant are past the retention. */
export function retentionCutoff(now: Date) {
  const cutoff = new Date(now);
  cutoff.setUTCDate(1);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - RETENTION_MONTHS);
  const lastDay = new Date(
    Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0),
  ).getUTCDate();
  cutoff.setUTCDate(Math.min(now.getUTCDate(), lastDay));
  return cutoff;
}

/**
 * Reads a request body of at most `maxBytes` bytes. Returns null as soon as it
 * is larger, without buffering the rest.
 */
export async function readLimitedText(request: Request, maxBytes: number) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
