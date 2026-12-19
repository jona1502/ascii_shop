import type { Product, Category } from "./types";
import catalog from "@/content/products";
export function getProducts(category?: Category): Product[] {
  return catalog.filter((p) => !category || p.category === category);
}
export function getProduct(slug: string) {
  return catalog.find((p) => p.slug === slug);
}
