// Server only: writes the cookieless page view statistics. IP address and user
// agent go into the daily hash and are neither stored nor logged.
import { randomBytes } from "node:crypto";
import type { Campaign } from "./campaign-rules";
import { getProduct } from "./catalog";
import { getListedCategories } from "./categories";
import { prisma } from "./db";
import { eventCutoff } from "./download-rules";
import {
  berlinDay,
  hourOf,
  MAX_VIEWS_PER_NETWORK_PER_DAY,
  networkOf,
  productView,
  retentionCutoff,
  visitorHash,
  type TrackedPath,
} from "./page-view-rules";

const LIMIT_PREFIX = "page-view:";
const LIMIT_LIFETIME_MS = 48 * 60 * 60 * 1000;

/**
 * Counts one view against the daily cap. The user agent is chosen by the
 * client, so it only matters when the address is unknown. The key holds the
 * salted hash of the day, which makes it start from zero every day.
 */
async function withinDailyCap(
  salt: string,
  ip: string | null,
  userAgent: string,
  now: Date,
) {
  const key =
    LIMIT_PREFIX + visitorHash(salt, ip && networkOf(ip), ip ? "" : userAgent);
  const { count } = await prisma.rateLimit.upsert({
    where: { key },
    create: { key, count: 1, expiresAt: new Date(now.getTime() + LIMIT_LIFETIME_MS) },
    update: { count: { increment: 1 } },
  });
  return count <= MAX_VIEWS_PER_NETWORK_PER_DAY;
}

/**
 * The salt of the day, created on the first view of the day. Concurrent first
 * requests all end up with the same salt: conflicting inserts are ignored and
 * every request reads back the row that won. Whoever created it also removes
 * older salts, expired views and expired download records.
 */
async function saltOfDay(day: string, now: Date) {
  const existing = await prisma.analyticsSalt.findUnique({ where: { day } });
  if (existing) return existing.salt;
  const { count } = await prisma.analyticsSalt.createMany({
    data: [{ day, salt: randomBytes(32).toString("hex") }],
    skipDuplicates: true,
  });
  if (count) {
    await prisma.$transaction([
      prisma.analyticsSalt.deleteMany({ where: { day: { lt: day } } }),
      prisma.pageView.deleteMany({
        where: { createdAt: { lt: retentionCutoff(now) } },
      }),
      prisma.campaignPurchase.deleteMany({
        where: { day: { lt: berlinDay(retentionCutoff(now)) } },
      }),
      // This is the shop's one daily job, so it runs without any download.
      prisma.downloadEvent.deleteMany({
        where: { createdAt: { lt: eventCutoff(now) } },
      }),
      prisma.rateLimit.deleteMany({
        where: { key: { startsWith: LIMIT_PREFIX }, expiresAt: { lte: now } },
      }),
    ]);
  }
  const row = await prisma.analyticsSalt.findUniqueOrThrow({ where: { day } });
  return row.salt;
}

/**
 * Records one view of a public page. Categories and products the shop does
 * not show are ignored, as is everything above the daily cap of a network.
 */
export async function recordPageView({
  view,
  channel = null,
  ip,
  userAgent,
  now = new Date(),
}: {
  view: TrackedPath;
  /** A name from the fixed campaign list, or null. */
  channel?: Campaign | null;
  ip: string | null;
  userAgent: string;
  now?: Date;
}) {
  let { path, productSlug } = view;
  if (view.categorySlug) {
    const categories = await getListedCategories();
    if (!categories.some(({ slug }) => slug === view.categorySlug)) return;
  }
  if (productSlug) {
    const product = await getProduct(productSlug);
    if (!product) return;
    ({ path, productSlug } = productView(product));
  }
  const salt = await saltOfDay(berlinDay(now), now);
  if (!(await withinDailyCap(salt, ip, userAgent, now))) return;
  const hash = visitorHash(salt, ip, userAgent);
  await prisma.pageView.create({
    data: { createdAt: hourOf(now), path, productSlug, visitorHash: hash, channel },
  });
}
