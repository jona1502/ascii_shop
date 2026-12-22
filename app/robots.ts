import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";

// The shop address is only known at runtime.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    // Pages with noindex stay crawlable, else the noindex is never seen.
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: new URL("/sitemap.xml", siteUrl(process.env.BETTER_AUTH_URL)).href,
  };
}
