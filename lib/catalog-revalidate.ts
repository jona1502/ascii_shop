import { revalidatePath } from "next/cache";

/**
 * Rebuilds cached pages after a catalog change. The routes are dynamic at the
 * moment (they read the database on every request), so nothing is cached and
 * this has no effect yet. Call it from the admin once pages get cached.
 * Without a slug every product page is refreshed. Pass the slug of a variant
 * too: its page lives on the primary scene, so revalidate both when unsure.
 */
export function revalidateCatalog(slug?: string) {
  revalidatePath("/");
  revalidatePath("/category/[slug]", "page");
  if (slug) revalidatePath(`/product/${slug}`);
  else revalidatePath("/product/[slug]", "page");
}

/**
 * Categories are part of the navbar, so every page changes with them. Like
 * above, this only matters once pages get cached.
 */
export function revalidateCategories() {
  revalidatePath("/", "layout");
}
