// Pure rules about what the shop shows and sells. Type imports only, so the
// tests can load this file directly.
import type { CartEntry, Package, Product } from "./types";
import { customOrderIdOf } from "./custom-order-rules.ts";

/** Statuses the shop shows. COMING_SOON is listed but cannot be bought. */
export const visibleStatuses = ["LIVE", "COMING_SOON"] as const;

export function isVisibleStatus(status: string) {
  return (visibleStatuses as readonly string[]).includes(status);
}

/** Only LIVE scenes can be bought. */
export function isPurchasableStatus(status: string) {
  return status === "LIVE";
}

/**
 * A pack can be sold only if there is something to deliver and the price is
 * a positive safe integer (cents). Guards against a LIVE scene that would
 * charge nothing or pay for an empty download.
 */
export function isSellablePack(pack: { price: number; files: readonly string[] }) {
  return (
    pack.files.length > 0 && Number.isSafeInteger(pack.price) && pack.price > 0
  );
}

/**
 * Resolves cart entries against an already loaded catalog, in order. An entry
 * resolves to null unless its scene is LIVE and its package is sellable.
 */
export function resolveEntries(
  catalog: readonly Product[],
  entries: readonly CartEntry[],
) {
  const bySlug = new Map(catalog.map((product) => [product.slug, product]));
  return entries.map((entry) => {
    const product = bySlug.get(entry.scene);
    const plan: Package | undefined = product?.packages.find(
      (candidate) => candidate.id === entry.package,
    );
    // A custom wallpaper is sold on /custom only, never through the cart.
    if (customOrderIdOf(entry.scene)) return null;
    if (!product?.available || !plan || !isSellablePack(plan)) return null;
    return { entry, product, plan };
  });
}
