// Pure selection of the scenes below a product. Only type imports and relative
// .ts imports, so the tests can load this file directly.
import type { Product } from "./types";
import { listingProducts } from "./variants.ts";

/**
 * Further scenes for a product page: same category first, within that the
 * purchasable ones before "Coming soon", else in catalog order. Pass the
 * visible catalog (`getCatalog`), so drafts and archived scenes never appear.
 */
export function relatedScenes(catalog: Product[], slug: string, count = 3) {
  const category = catalog.find((product) => product.slug === slug)?.category;
  const rank = (product: Product) =>
    (product.category === category ? 0 : 2) + (product.available ? 0 : 1);
  return listingProducts(catalog)
    .filter((product) => product.slug !== slug)
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, count);
}
