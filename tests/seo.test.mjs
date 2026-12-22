import test from "node:test";
import assert from "node:assert/strict";

const scene = (slug, change = {}) => ({
  slug,
  name: slug.toUpperCase(),
  description: "",
  category: "nature",
  available: true,
  packages: [],
  ...change,
});

test("The base address comes from the shop URL, with a safe fallback", { todo: true }, async () => {
  const { siteUrl } = await import("../lib/seo.ts");
  assert.equal(siteUrl("http://localhost:3000").href, "http://localhost:3000/");
  // Only the origin counts, a path or trailing slash is dropped.
  assert.equal(siteUrl("https://shop.example/x/").href, "https://shop.example/");
  for (const value of [undefined, "", "not a url", "ftp://shop.example"]) {
    assert.equal(siteUrl(value).href, "https://asciishop.com/", String(value));
  }
});

test("The sitemap lists home, used categories, primary scenes and install", { todo: true }, async () => {
  const { sitemapPaths } = await import("../lib/seo.ts");
  const catalog = [
    scene("aurora"),
    scene("cologne", {
      category: "cities",
      variants: [
        { slug: "cologne", label: "Night" },
        { slug: "cologne_day", label: "Day" },
      ],
    }),
    scene("cologne_day", { category: "cities", variantOf: "cologne" }),
    scene("arminia", { category: "football", available: false }),
  ];
  assert.deepEqual(sitemapPaths(catalog), [
    "/",
    "/category/nature",
    "/category/cities",
    "/category/football",
    "/product/aurora",
    "/product/cologne",
    "/product/arminia",
    "/install",
  ]);
});

test("Categories without a visible scene stay out of the sitemap", { todo: true }, async () => {
  const { sitemapPaths } = await import("../lib/seo.ts");
  assert.deepEqual(sitemapPaths([scene("aurora")]), [
    "/",
    "/category/nature",
    "/product/aurora",
    "/install",
  ]);
  assert.deepEqual(sitemapPaths([]), ["/", "/install"]);
});

test("A public page gets one canonical address and full share tags", { todo: true }, async () => {
  const { pageMetadata, defaultShareImage } = await import("../lib/seo.ts");
  const metadata = pageMetadata({
    path: "/install",
    title: "How to install",
    description: "Setup.",
  });
  assert.equal(metadata.title, "How to install");
  assert.equal(metadata.description, "Setup.");
  assert.equal(metadata.alternates.canonical, "/install");
  assert.deepEqual(metadata.openGraph, {
    type: "website",
    siteName: "ASCII Shop",
    title: "How to install",
    description: "Setup.",
    url: "/install",
    images: [defaultShareImage],
  });
  assert.deepEqual(metadata.twitter, { card: "summary_large_image" });
  assert.equal(defaultShareImage.width, 1200);
  assert.equal(defaultShareImage.height, 630);
});

test("A page without own title keeps the default title of the layout", { todo: true }, async () => {
  const { pageMetadata, defaultTitle, defaultDescription } = await import("../lib/seo.ts");
  const metadata = pageMetadata({ path: "/" });
  assert.equal("title" in metadata, false);
  assert.equal(metadata.openGraph.title, defaultTitle);
  assert.equal(metadata.description, defaultDescription);
});

test("A scene shares its desktop poster with size and alt text", { todo: true }, async () => {
  const { posterImage } = await import("../lib/seo.ts");
  assert.deepEqual(
    posterImage("Northern Lights", "https://assets.example/aurora/desktop.mp4"),
    {
      url: "https://assets.example/aurora/desktop.jpg",
      width: 960,
      height: 540,
      alt: "Preview of the Northern Lights wallpaper",
    },
  );
  assert.equal(posterImage("x", undefined), undefined);
});
