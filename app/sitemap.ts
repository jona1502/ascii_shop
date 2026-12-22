import type { MetadataRoute } from "next";
import { getCatalog } from "@/lib/catalog";
import { siteUrl, sitemapPaths } from "@/lib/seo";

// The catalog and the shop address are only known at runtime.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl(process.env.BETTER_AUTH_URL);
  return sitemapPaths(await getCatalog()).map((path) => ({
    url: new URL(path, base).href,
  }));
}
