import type { MetadataRoute } from "next";
import { getCatalog } from "@/lib/catalog";
import { getListedCategories } from "@/lib/categories";
import { siteUrl, sitemapPaths } from "@/lib/seo";

// The catalog and the shop address are only known at runtime.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl(process.env.BETTER_AUTH_URL);
  const [catalog, categories] = await Promise.all([
    getCatalog(),
    getListedCategories(),
  ]);
  const slugs = categories.map(({ slug }) => slug);
  return sitemapPaths(catalog, slugs).map((path) => ({
    url: new URL(path, base).href,
  }));
}
