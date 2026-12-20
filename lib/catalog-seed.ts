// Writes imported catalog rows to the database. No `@/` imports so the seed
// script can run it directly; the client is passed in.
import type { PrismaClient } from "@prisma/client";
import type { ImportedCatalog } from "./catalog-import";

type Options = {
  /** Write nothing unless the Product table is empty. */
  onlyIfEmpty?: boolean;
};

/**
 * Upserts categories, products and their files by slug, so it can run again.
 * Everything runs in one transaction. Returns whether anything was written.
 * Without `onlyIfEmpty` it overwrites every seeded field of the scenes it
 * lists, including edits made later in the admin; scenes it does not list are
 * left alone.
 */
export async function seedCatalog(
  db: PrismaClient,
  catalog: ImportedCatalog,
  { onlyIfEmpty = false }: Options = {},
): Promise<boolean> {
  return db.$transaction(
    async (tx) => {
      // Several instances can start at once; the first one seeds.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"seed-catalog"}, 0))`;
      if (onlyIfEmpty && (await tx.product.count()) > 0) return false;

      const categoryIds = new Map<string, string>();
      for (const { slug, name, sortOrder } of catalog.categories) {
        const category = await tx.category.upsert({
          where: { slug },
          update: { name, sortOrder },
          create: { slug, name, sortOrder },
        });
        categoryIds.set(slug, category.id);
      }

      const productIds = new Map<string, string>();
      for (const row of catalog.products) {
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
        const primaryId = row.variantOf ? productIds.get(row.variantOf) : null;
        if (row.variantOf && !primaryId)
          throw new Error("Unknown variant group: " + row.variantOf);
        await tx.product.update({
          where: { slug: row.slug },
          data: { primaryId: primaryId ?? null },
        });
      }
      return true;
    },
    { timeout: 30_000 },
  );
}
