import type { MetadataRoute } from "next";
import { getCatalog } from "@/lib/catalog";
import { getListedCategories } from "@/lib/categories";
import { customPath } from "@/lib/custom-order-rules";
import { siteUrl, sitemapPaths } from "@/lib/seo";
import { getSettings } from "@/lib/settings";

// The catalog and the shop address are only known at runtime.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl(process.env.BETTER_AUTH_URL);
  const [catalog, categories, settings] = await Promise.all([
    getCatalog(),
    getListedCategories(),
    getSettings(),
  ]);
  const slugs = categories.map(({ slug }) => slug);
  const paths = sitemapPaths(catalog, slugs);
  if (settings.customOrders) paths.push(customPath);
  return paths.map((path) => ({
    url: new URL(path, base).href,
  }));
}
