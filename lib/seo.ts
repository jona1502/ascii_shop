// Pure selection for sitemap, robots and page metadata. Only type imports and
// relative .ts imports, so the tests can load this file directly.
import { categories, type Category, type Product } from "./types.ts";
import { listingProducts } from "./variants.ts";

const fallbackOrigin = "https://asciishop.com";

/**
 * Public base address of the shop, from BETTER_AUTH_URL. Read it at runtime:
 * the Docker build has no environment.
 */
export function siteUrl(shopUrl: string | undefined) {
  if (shopUrl && URL.canParse(shopUrl)) {
    const url = new URL(shopUrl);
    if (url.protocol === "https:" || url.protocol === "http:") {
      return new URL(url.origin);
    }
  }
  return new URL(fallbackOrigin);
}

/**
 * Paths of the public pages, from the visible catalog. Variant scenes live on
 * the page of their primary scene. The legal pages are placeholders and are
 * left out on purpose.
 */
export function sitemapPaths(catalog: Product[]) {
  const scenes = listingProducts(catalog);
  const used = (Object.keys(categories) as Category[]).filter((category) =>
    scenes.some((scene) => scene.category === category),
  );
  return [
    "/",
    ...used.map((category) => `/category/${category}`),
    ...scenes.map((scene) => `/product/${scene.slug}`),
    "/install",
  ];
}
