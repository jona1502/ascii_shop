import type { Product } from "./types";

export type VariantEntry = { param: string; label: string; product: Product };

const timesOfDay = new Set([
  "dawn",
  "morning",
  "day",
  "evening",
  "dusk",
  "night",
]);

/** What the variants of a group differ in, as far as their labels tell. */
export function variantGroupLabel(labels: string[]) {
  return labels.length &&
    labels.every((label) => timesOfDay.has(label.toLowerCase()))
    ? "Time of day"
    : "Variant";
}

/** Query parameter value for a variant label, e.g. "Day" -> "day". */
export function variantParam(label: string) {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

/** Products that get their own card: scenes folded into a group are hidden. */
export function listingProducts(products: Product[]) {
  return products.filter((product) => !product.variantOf);
}

/**
 * Resolves the variants of a primary product to full products. Returns an
 * empty list for products without a group (or for non-primary scenes).
 */
export function getVariantGroup(
  products: Product[],
  product: Product,
): VariantEntry[] {
  if (!product.variants) return [];
  return product.variants.map(({ slug, label }) => {
    const member = products.find((candidate) => candidate.slug === slug);
    if (!member) throw new Error("Unknown variant: " + slug);
    return { param: variantParam(label), label, product: member };
  });
}

/** The first variant is the default; unknown parameters fall back to it. */
export function pickVariant(group: VariantEntry[], param?: string) {
  return group.find((entry) => entry.param === param) ?? group[0];
}
