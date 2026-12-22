// Server only: writes the cookieless page view statistics. IP address and user
// agent go into the daily hash and are neither stored nor logged.
import { randomBytes } from "node:crypto";
import { getProduct } from "./catalog";
import { prisma } from "./db";
import {
  berlinDay,
  MAX_VIEWS_PER_VISITOR_PER_DAY,
  productView,
  retentionCutoff,
  visitorHash,
  type TrackedPath,
} from "./page-view-rules";
import { categories } from "./types";

/**
 * The salt of the day, created on the first view of the day. Concurrent first
 * requests all end up with the same salt: conflicting inserts are ignored and
 * every request reads back the row that won. Whoever created it also removes
 * older salts and expired views.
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
    ]);
  }
  const row = await prisma.analyticsSalt.findUniqueOrThrow({ where: { day } });
  return row.salt;
}

/**
 * Records one view of a public page. Unknown categories and products the shop
 * does not show are ignored, as is everything above the daily cap of a visitor.
 */
export async function recordPageView({
  view,
  ip,
  userAgent,
  now = new Date(),
}: {
  view: TrackedPath;
  ip: string | null;
  userAgent: string;
  now?: Date;
}) {
  let { path, productSlug } = view;
  if (view.categorySlug && !Object.hasOwn(categories, view.categorySlug)) return;
  if (productSlug) {
    const product = await getProduct(productSlug);
    if (!product) return;
    ({ path, productSlug } = productView(product));
  }
  const salt = await saltOfDay(berlinDay(now), now);
  const hash = visitorHash(salt, ip, userAgent);
  const views = await prisma.pageView.count({ where: { visitorHash: hash } });
  if (views >= MAX_VIEWS_PER_VISITOR_PER_DAY) return;
  await prisma.pageView.create({
    data: { createdAt: now, path, productSlug, visitorHash: hash },
  });
}
