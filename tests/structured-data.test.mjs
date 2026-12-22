import test from "node:test";
import assert from "node:assert/strict";

const todo = { todo: true };
const origin = new URL("https://shop.example");

const scene = (slug, change = {}) => ({
  slug,
  name: slug.toUpperCase(),
  description: `About ${slug}.`,
  category: "nature",
  available: true,
  packages: [
    { id: "komplett", name: "Wallpaper pack", price: 300, files: ["a.mp4"] },
  ],
  ...change,
});
const images = (slug) => [`/previews/${slug}/desktop.jpg`];
const data = async (change) => {
  const { productData } = await import("../lib/structured-data.ts");
  return productData({
    origin,
    primary: scene("aurora"),
    variants: [],
    checkoutOpen: true,
    images,
    ...change,
  });
};

test("A scene on sale is a product with one offer", todo, async () => {
  assert.deepEqual(await data(), {
    "@context": "https://schema.org",
    "@type": "Product",
    sku: "aurora",
    name: "AURORA",
    description: "About aurora.",
    image: ["https://shop.example/previews/aurora/desktop.jpg"],
    offers: {
      "@type": "Offer",
      url: "https://shop.example/product/aurora",
      price: "3.00",
      priceCurrency: "EUR",
      availability: "https://schema.org/InStock",
    },
  });
});

test("Nothing unknown is claimed", todo, async () => {
  // Property names only: image paths hold words like "previews".
  const text = JSON.stringify(await data(), (key, value) =>
    typeof value === "string" ? "" : value,
  );
  for (const word of [
    "brand",
    "review",
    "aggregateRating",
    "shipping",
    "Return",
    "address",
  ])
    assert.equal(text.includes(word), false, word);
});

test("A stopped checkout offers nothing as in stock", todo, async () => {
  const product = await data({ checkoutOpen: false });
  assert.equal(
    product.offers.availability,
    "https://schema.org/OutOfStock",
  );
});

test("A scene that cannot be bought has no product data", todo, async () => {
  const soon = scene("aurora", { available: false });
  assert.equal(await data({ primary: soon }), null);
  const empty = scene("aurora", {
    packages: [{ id: "komplett", name: "Pack", price: 300, files: [] }],
  });
  assert.equal(await data({ primary: empty }), null);
});

test("A long description is shortened and an empty one left out", todo, async () => {
  const long = scene("aurora", { description: "Slow light.\n\n".repeat(100) });
  const short = (await data({ primary: long })).description;
  assert.ok(short.length <= 500 && short.endsWith("."));
  assert.equal(short.includes("\n"), false);
  const none = await data({ primary: scene("aurora", { description: "" }) });
  assert.equal("description" in none, false);
});

test("Variants form one group on the canonical address", todo, async () => {
  const primary = scene("cologne", { groupName: "Cologne" });
  const variants = [
    { param: "night", label: "Night", product: primary },
    { param: "day", label: "Day", product: scene("cologne_day") },
    {
      param: "dawn",
      label: "Dawn",
      product: scene("cologne_dawn", { available: false }),
    },
  ];
  const group = await data({ primary, variants });
  assert.equal(group["@type"], "ProductGroup");
  assert.equal(group.productGroupID, "cologne");
  assert.equal(group.name, "Cologne");
  assert.equal(group.url, "https://shop.example/product/cologne");
  // Google knows no property for the time of day.
  assert.equal("variesBy" in group, false);
  assert.deepEqual(
    group.hasVariant.map(({ sku, offers }) => [sku, offers.url]),
    [
      ["cologne", "https://shop.example/product/cologne"],
      ["cologne_day", "https://shop.example/product/cologne?variant=day"],
    ],
  );
  assert.equal("@context" in group.hasVariant[0], false);
});

test("Breadcrumbs skip a level without a page", todo, async () => {
  const { breadcrumbData } = await import("../lib/structured-data.ts");
  const trail = breadcrumbData(origin, [
    { name: "Home", path: "/" },
    { name: "Hidden" },
    { name: "Aurora", path: "/product/aurora" },
  ]);
  assert.deepEqual(trail.itemListElement, [
    {
      "@type": "ListItem",
      position: 1,
      name: "Home",
      item: "https://shop.example/",
    },
    {
      "@type": "ListItem",
      position: 2,
      name: "Aurora",
      item: "https://shop.example/product/aurora",
    },
  ]);
});

test("The home page names the site and the shop, nothing more", todo, async () => {
  const { homeData } = await import("../lib/structured-data.ts");
  const [site, shop] = homeData(origin, ["https://social.example/x"]);
  assert.deepEqual(site, {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "ASCII Shop",
    alternateName: "ascii_shop",
    url: "https://shop.example/",
  });
  assert.deepEqual(shop, {
    "@context": "https://schema.org",
    "@type": "OnlineStore",
    name: "ASCII Shop",
    alternateName: "ascii_shop",
    url: "https://shop.example/",
    logo: "https://shop.example/apple-icon.png",
    sameAs: ["https://social.example/x"],
  });
});

test("Admin texts cannot leave the script element", todo, async () => {
  const { jsonLdText } = await import("../lib/structured-data.ts");
  const hostile =
    "</script><script>alert(1)</script><!-- & \u2028\u2029 \"quoted\" \\";
  const product = await data({
    primary: scene("aurora", { name: hostile, description: hostile }),
  });
  const text = jsonLdText(product);
  assert.doesNotMatch(text, /[<>&\u2028\u2029]/);
  assert.deepEqual(JSON.parse(text), product);
  assert.equal(JSON.parse(text).name, hostile);
});
