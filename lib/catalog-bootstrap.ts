import catalog from "@/content/products";
import { importCatalog } from "./catalog-import";
import { seedCatalog } from "./catalog-seed";
import { prisma } from "./db";
import { categories } from "./types";

/**
 * Imports content/products into the database when it has no products yet, so
 * a fresh deployment has a catalog without a manual step. Never touches an
 * existing catalog: later edits in the admin stay. Runs at server start (see
 * instrumentation.ts). Use `npm run db:seed-catalog` to force the import.
 */
export async function ensureCatalog() {
  const seeded = await seedCatalog(prisma, importCatalog(catalog, categories), {
    onlyIfEmpty: true,
  });
  if (seeded) console.info(`[catalog] imported ${catalog.length} scenes`);
}
