import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { Period } from "@/lib/report-period";
import type { ChannelCount, DayRow } from "@/lib/traffic";
import { stripeKeyMode } from "@/lib/stripe-mode";

/** Rows per top list. */
const TOP = 10;

export type TopPage = { path: string; views: number; visitors: number };

export type TopProduct = {
  slug: string;
  /** Null when the product no longer exists. */
  name: string | null;
  views: number;
  visitors: number;
  sold: number;
};

export type Traffic = {
  views: number;
  /** Distinct visitor hashes, which is daily visitors added up. */
  visitors: number;
  /** Orders in the period since recording began, counted like the sales report. */
  orders: number;
  days: DayRow[];
  pages: TopPage[];
  products: TopProduct[];
  /** Visitors who came through a campaign link; keys are Berlin days. */
  channelDays: ChannelCount[];
  /** The same per product; keys are product slugs. */
  channelProducts: (ChannelCount & { name: string | null })[];
  /** Purchases per campaign; keys are channel names. */
  channelPurchases: ChannelCount[];
};

/**
 * Traffic of a period, aggregated in the database. `createdAt` is a timestamp
 * without time zone holding UTC, hence the double conversion for Berlin days.
 */
export async function loadTraffic(period: Period): Promise<Traffic> {
  // Dates are bound as timestamptz. Comparing those with the column directly
  // would depend on the time zone of the database session.
  const from = Prisma.sql`(${period.from}::timestamptz AT TIME ZONE 'UTC')`;
  const to = Prisma.sql`(${period.to}::timestamptz AT TIME ZONE 'UTC')`;
  const inPeriod = Prisma.sql`"createdAt" >= ${from} AND "createdAt" < ${to}`;

  // Older orders have no recorded visitors to compare with.
  const sinceRecording = Prisma.sql`"createdAt" >= (SELECT min("createdAt") FROM "PageView")`;

  // Once the shop is live, test orders are no sales.
  const noTestOrders =
    stripeKeyMode(process.env.STRIPE_SECRET_KEY) === "live"
      ? Prisma.sql`AND NOT starts_with("stripeSessionId", 'cs_test_')`
      : Prisma.empty;

  const noTestPurchases =
    stripeKeyMode(process.env.STRIPE_SECRET_KEY) === "live"
      ? Prisma.sql`AND NOT "test"`
      : Prisma.empty;

  const [
    totals,
    days,
    pages,
    products,
    orders,
    channelDays,
    channelProducts,
    channelPurchases,
  ] = await Promise.all([
    prisma.$queryRaw<{ views: bigint; visitors: bigint }[]>`
      SELECT count(*) AS views, count(DISTINCT "visitorHash") AS visitors
      FROM "PageView"
      WHERE ${inPeriod}`,
    prisma.$queryRaw<{ day: string; views: bigint; visitors: bigint }[]>`
      SELECT
        to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD') AS day,
        count(*) AS views,
        count(DISTINCT "visitorHash") AS visitors
      FROM "PageView"
      WHERE ${inPeriod}
      GROUP BY 1
      ORDER BY 1`,
    prisma.$queryRaw<{ path: string; views: bigint; visitors: bigint }[]>`
      SELECT "path", count(*) AS views, count(DISTINCT "visitorHash") AS visitors
      FROM "PageView"
      WHERE ${inPeriod}
      GROUP BY "path"
      ORDER BY views DESC, "path"
      LIMIT ${TOP}`,
    // Sold items may name a variant scene, views always name the primary.
    prisma.$queryRaw<
      { slug: string; name: string | null; views: bigint; visitors: bigint; sold: bigint }[]
    >`
      WITH viewed AS (
        SELECT "productSlug" AS slug, count(*) AS views,
          count(DISTINCT "visitorHash") AS visitors
        FROM "PageView"
        WHERE ${inPeriod} AND "productSlug" IS NOT NULL
        GROUP BY "productSlug"
        ORDER BY views DESC, slug
        LIMIT ${TOP}
      ),
      sold AS (
        SELECT COALESCE(main."slug", item."scene") AS slug, count(*) AS sold
        FROM "OrderItem" item
        JOIN "Order" o ON o."id" = item."orderId"
        LEFT JOIN "Product" scene ON scene."slug" = item."scene"
        LEFT JOIN "Product" main ON main."id" = scene."primaryId"
        WHERE o."createdAt" >= ${from} AND o."createdAt" < ${to}
          AND o."status" <> 'PENDING' AND o.${sinceRecording}
          ${noTestOrders}
        GROUP BY 1
      )
      SELECT viewed.slug, COALESCE(product."groupName", product."name") AS name,
        viewed.views, viewed.visitors, COALESCE(sold.sold, 0) AS sold
      FROM viewed
      LEFT JOIN sold ON sold.slug = viewed.slug
      LEFT JOIN "Product" product ON product."slug" = viewed.slug
      ORDER BY viewed.views DESC, viewed.slug`,
    prisma.$queryRaw<{ orders: bigint }[]>`
      SELECT count(*) AS orders
      FROM "Order"
      WHERE ${inPeriod} AND "status" <> 'PENDING'
        AND ${sinceRecording}
        ${noTestOrders}`,
    prisma.$queryRaw<{ day: string; channel: string; visitors: bigint }[]>`
      SELECT
        to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD') AS day,
        "channel",
        count(DISTINCT "visitorHash") AS visitors
      FROM "PageView"
      WHERE ${inPeriod} AND "channel" IS NOT NULL
      GROUP BY 1, 2`,
    // The name is kept on the first view of a visit only. The hash of the day
    // links the other views of that visitor to it.
    prisma.$queryRaw<
      { slug: string; name: string | null; channel: string; visitors: bigint }[]
    >`
      WITH came AS (
        SELECT DISTINCT "visitorHash", "channel"
        FROM "PageView"
        WHERE ${inPeriod} AND "channel" IS NOT NULL
      )
      SELECT view."productSlug" AS slug,
        COALESCE(product."groupName", product."name") AS name,
        came."channel", count(DISTINCT view."visitorHash") AS visitors
      FROM (
        SELECT "productSlug", "visitorHash" FROM "PageView"
        WHERE ${inPeriod} AND "productSlug" IS NOT NULL
      ) view
      JOIN came ON came."visitorHash" = view."visitorHash"
      LEFT JOIN "Product" product ON product."slug" = view."productSlug"
      GROUP BY 1, 2, 3`,
    prisma.$queryRaw<{ channel: string; purchases: bigint }[]>`
      SELECT "channel", sum("count") AS purchases
      FROM "CampaignPurchase"
      WHERE "day" >= ${period.fromDay} AND "day" <= ${period.toDay}
        ${noTestPurchases}
      GROUP BY "channel"`,
  ]);

  return {
    views: Number(totals[0].views),
    visitors: Number(totals[0].visitors),
    orders: Number(orders[0].orders),
    days: days.map((row) => ({
      day: row.day,
      views: Number(row.views),
      visitors: Number(row.visitors),
    })),
    pages: pages.map((row) => ({
      path: row.path,
      views: Number(row.views),
      visitors: Number(row.visitors),
    })),
    products: products.map((row) => ({
      slug: row.slug,
      name: row.name,
      views: Number(row.views),
      visitors: Number(row.visitors),
      sold: Number(row.sold),
    })),
    channelDays: channelDays.map((row) => ({
      key: row.day,
      channel: row.channel,
      count: Number(row.visitors),
    })),
    channelProducts: channelProducts.map((row) => ({
      key: row.slug,
      name: row.name,
      channel: row.channel,
      count: Number(row.visitors),
    })),
    channelPurchases: channelPurchases.map((row) => ({
      key: row.channel,
      channel: row.channel,
      count: Number(row.purchases),
    })),
  };
}
