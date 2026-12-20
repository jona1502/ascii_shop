import { cache } from "react";
import type { Prisma, ProductStatus } from "@prisma/client";
import { buildProducts } from "./catalog-map";
import { prisma } from "./db";
import { categories, type Category, type Product } from "./types";
import { getVariantGroup, listingProducts } from "./variants";

/** Statuses the shop shows. COMING_SOON is listed but cannot be bought. */
const visibleStatuses: ProductStatus[] = ["LIVE", "COMING_SOON"];

const include = {
  category: { select: { slug: true } },
  primary: { select: { slug: true } },
  files: { select: { key: true, sortOrder: true } },
} satisfies Prisma.ProductInclude;

function toProducts(rows: Prisma.ProductGetPayload<{ include: typeof include }>[]) {
  return buildProducts(
    rows.filter((row) => Object.hasOwn(categories, row.category.slug)),
  );
}

/**
 * Every scene the shop shows (LIVE and COMING_SOON), including scenes folded
 * into a variant group. DRAFT and ARCHIVED scenes are hidden. Deduplicated
 * within one request.
 */
export const getCatalog = cache(async (): Promise<Product[]> =>
  toProducts(
    await prisma.product.findMany({
      where: { status: { in: visibleStatuses } },
      include,
      orderBy: { sortOrder: "asc" },
    }),
  ),
);

/** Products for listings: one entry per variant group. */
export async function getProducts(category?: Category) {
  return listingProducts(await getCatalog()).filter(
    (product) => !category || product.category === category,
  );
}

/** Variants of a primary product, resolved to products (empty if none). */
export async function getVariants(product: Product) {
  return getVariantGroup(await getCatalog(), product);
}

/** A scene the shop shows, or undefined for hidden and unknown scenes. */
export async function getProduct(slug: string) {
  return (await getCatalog()).find((product) => product.slug === slug);
}

/**
 * Scenes by slug regardless of status. For paid orders: downloads, names in
 * the account and order snapshots must keep working for ARCHIVED scenes.
 * Never use this to decide what may be sold.
 */
export async function getProductsAnyStatus(
  slugs: string[],
  db: Pick<Prisma.TransactionClient, "product"> = prisma,
) {
  const rows = await db.product.findMany({
    where: { slug: { in: slugs } },
    include,
  });
  return new Map(toProducts(rows).map((product) => [product.slug, product]));
}
