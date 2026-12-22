import seedCategories from "@/content/categories.json";
import catalog from "@/content/products";
import { importCatalog } from "./catalog-import";
import { seedCatalog } from "./catalog-seed";
import { prisma } from "./db";

/**
 * Imports content/products into the database when it has no products yet, so
 * a fresh deployment has a catalog without a manual step. Never touches an
 * existing catalog: later edits in the admin stay. Runs at server start (see
 * instrumentation.ts). Use `npm run db:seed-catalog` to force the import.
 */
export async function ensureCatalog() {
  const entries = Object.entries(seedCategories);
  const imported = importCatalog(
    catalog,
    Object.fromEntries(entries.map(([slug, { name }]) => [slug, name])),
    Object.fromEntries(entries.map(([slug, { cover }]) => [slug, cover])),
  );
  const seeded = await seedCatalog(prisma, imported, { onlyIfEmpty: true });
  if (seeded) console.info(`[catalog] imported ${catalog.length} scenes`);
}
