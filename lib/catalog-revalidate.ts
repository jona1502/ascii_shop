import { revalidatePath } from "next/cache";

/**
 * Call after changing the catalog so cached pages are rebuilt. Without a
 * slug every product page is refreshed. Pass the slug of a variant too: its
 * page lives on the primary scene, so revalidate both when unsure.
 */
export function revalidateCatalog(slug?: string) {
  revalidatePath("/");
  revalidatePath("/category/[slug]", "page");
  if (slug) revalidatePath(`/product/${slug}`);
  else revalidatePath("/product/[slug]", "page");
}
