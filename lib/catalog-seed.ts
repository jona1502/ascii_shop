// Writes imported catalog rows to the database. No `@/` imports so the seed
// script can run it directly; the client is passed in.
import type { PrismaClient } from "@prisma/client";
import type { ImportedCatalog } from "./catalog-import";

type Options = {
  /** Write nothing unless the Product table is empty. */
  onlyIfEmpty?: boolean;
  /** Also overwrite scenes that already exist. Default: create missing only. */
  overwrite?: boolean;
};

/**
 * Creates missing products, their categories and files by slug, so it can run
 * again. Everything runs in one transaction. Returns whether anything was
 * written. Scenes that already exist are left alone (status, price, files and
 * admin edits stay) unless `overwrite` is set; then every seeded field of the
 * scenes it lists is reset. Scenes it does not list are never touched.
 */
export async function seedCatalog(
  db: PrismaClient,
  catalog: ImportedCatalog,
  { onlyIfEmpty = false, overwrite = false }: Options = {},
): Promise<boolean> {
  return db.$transaction(
    async (tx) => {
      // Several instances can start at once; the first one seeds.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"seed-catalog"}, 0))`;
      if (onlyIfEmpty && (await tx.product.count()) > 0) return false;

      const productIds = new Map(
        (await tx.product.findMany({ select: { id: true, slug: true } })).map(
          ({ id, slug }) => [slug, id],
        ),
      );
      const written: string[] = [];

      const categoryIds = new Map<string, string>();
      // Only categories of scenes that get written: a category the admin
      // emptied and deleted must not come back.
      const needed = new Set(
        catalog.products
          .filter((row) => overwrite || !productIds.has(row.slug))
          .map((row) => row.category),
      );
      for (const { slug, ...data } of catalog.categories) {
        if (!needed.has(slug)) continue;
        const category = await tx.category.upsert({
          where: { slug },
          update: overwrite ? data : {},
          create: { slug, ...data },
        });
        categoryIds.set(slug, category.id);
      }

      for (const row of catalog.products) {
        if (!overwrite && productIds.has(row.slug)) continue;
        const categoryId = categoryIds.get(row.category);
        if (!categoryId) throw new Error("Unknown category: " + row.category);
        const data = {
          name: row.name,
          description: row.description,
          categoryId,
          status: row.status,
          price: row.price,
          currency: row.currency,
          groupName: row.groupName,
          variantLabel: row.variantLabel,
          sortOrder: row.sortOrder,
          featured: row.featured,
        };
        const product = await tx.product.upsert({
          where: { slug: row.slug },
          update: data,
          create: { slug: row.slug, ...data },
        });
        productIds.set(row.slug, product.id);
        written.push(row.slug);

        await tx.productFile.deleteMany({
          where: { productId: product.id, key: { notIn: row.files } },
        });
        for (const [sortOrder, key] of row.files.entries()) {
          await tx.productFile.upsert({
            where: { productId_key: { productId: product.id, key } },
            update: { sortOrder },
            create: { productId: product.id, key, sortOrder },
          });
        }
      }

      // Variant groups point at their primary scene, which exists by now.
      for (const row of catalog.products) {
        if (!written.includes(row.slug)) continue;
        const primaryId = row.variantOf ? productIds.get(row.variantOf) : null;
        if (row.variantOf && !primaryId)
          throw new Error("Unknown variant group: " + row.variantOf);
        await tx.product.update({
          where: { slug: row.slug },
          data: { primaryId: primaryId ?? null },
        });
      }
      return written.length > 0;
    },
    { timeout: 30_000 },
  );
}
