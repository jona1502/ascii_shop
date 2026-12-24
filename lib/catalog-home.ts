// Pure selection of the scenes the home page highlights. Type imports only,
// so the tests can load this file directly.
import type { Product } from "./types";

export type HomeSelection = {
  /** The "New" list: the first live scenes in catalog order. */
  fresh: Product[];
  /** The "Popular" list: live scenes the admin marked as featured. */
  popular: Product[];
  /** Target of the hero link: the first featured live scene, else the first live one. */
  hero: Product | undefined;
  /** The hero scene is a featured one (else it is just the newest). */
  heroFeatured: boolean;
};

/**
 * Picks what the home page shows from the visible catalog (ordered by
 * sortOrder, as `getCatalog` returns it). Only live scenes qualify, because
 * the lists are meant to sell. A scene folded into a variant group is shown
 * as its primary scene, and every scene appears once per list.
 */
export function homeSelection(catalog: readonly Product[]): HomeSelection {
  const bySlug = new Map(catalog.map((product) => [product.slug, product]));
  const resolve = (products: readonly Product[]) => {
    const seen = new Set<string>();
    return products.flatMap((product) => {
      const shown = product.variantOf ? bySlug.get(product.variantOf) : product;
      if (!shown?.available || seen.has(shown.slug)) return [];
      seen.add(shown.slug);
      return [shown];
    });
  };
  const live = catalog.filter((product) => product.available);
  const fresh = resolve(live);
  const popular = resolve(live.filter((product) => product.featured));
  return {
    // "New" shares its row with the categories as a 2x2 grid.
    fresh: fresh.slice(0, 4),
    popular: popular.slice(0, 5),
    hero: popular[0] ?? fresh[0],
    heroFeatured: popular.length > 0,
  };
}
