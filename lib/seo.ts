// Pure selection for sitemap, robots and page metadata. Only type imports and
// relative .ts imports, so the tests can load this file directly.
import type { Product } from "./types.ts";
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
 * Paths of the public pages, from the visible catalog and the slugs of the
 * shown categories in their order. Variant scenes live on the page of their
 * primary scene. The legal pages name the seller, a private person: they carry
 * noindex and are left out on purpose.
 */
export function sitemapPaths(
  catalog: Product[],
  categories: readonly string[],
) {
  const scenes = listingProducts(catalog);
  const used = categories.filter((category) =>
    scenes.some((scene) => scene.category === category),
  );
  return [
    "/",
    ...used.map((category) => `/category/${category}`),
    ...scenes.map((scene) => `/product/${scene.slug}`),
    "/install",
    "/help",
  ];
}

export const siteName = "ASCII Shop";
export const defaultTitle = "ASCII Shop · Animated Wallpapers";
export const defaultDescription =
  "Animated ASCII wallpapers for your desktop. As seamless video loops and still images.";

/** For pages that must not show up in search results. */
export const noindex = { index: false };

export type ShareImage = {
  url: string;
  width: number;
  height: number;
  alt: string;
};

export const defaultShareImage: ShareImage = {
  url: "/og-default.png",
  width: 1200,
  height: 630,
  alt: "ascii_shop: animated ASCII wallpapers for your desktop",
};

/**
 * Canonical address and share tags of a public page. Next.js replaces the
 * openGraph object of the layout as a whole, so every page builds it here.
 * Relative addresses are resolved against metadataBase.
 */
export function pageMetadata({
  path,
  title,
  description = defaultDescription,
  image = defaultShareImage,
}: {
  path: string;
  title?: string;
  description?: string;
  image?: ShareImage;
}) {
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: path },
    openGraph: {
      type: "website" as const,
      siteName,
      title: title ?? defaultTitle,
      description,
      url: path,
      images: [image],
    },
    twitter: { card: "summary_large_image" as const },
  };
}

/** The poster beside the desktop preview video (960x540 on the preview bucket). */
export function posterImage(
  name: string,
  videoUrl: string | undefined,
): ShareImage | undefined {
  if (!videoUrl) return undefined;
  return {
    url: videoUrl.replace(/\.mp4$/, ".jpg"),
    width: 960,
    height: 540,
    alt: `Preview of the ${name} wallpaper`,
  };
}
