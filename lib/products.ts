import type { Product, Category } from "./types";
import catalog from "@/content/products";
import { getVariantGroup, listingProducts } from "./variants";
/** Products for listings: one entry per variant group. */
export function getProducts(category?: Category): Product[] {
  return listingProducts(catalog).filter(
    (p) => !category || p.category === category,
  );
}
/** Variants of a primary product, resolved to products (empty if none). */
export function getVariants(product: Product) {
  return getVariantGroup(catalog, product);
}
/** Every purchasable scene, including scenes folded into a variant group. */
export function getProduct(slug: string) {
  return catalog.find((p) => p.slug === slug);
}
