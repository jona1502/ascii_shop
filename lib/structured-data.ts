// JSON-LD of the public pages. Only facts the page shows: no rating, brand,
// address, shipping or return data. Pure, with type imports and relative .ts
// imports only, so the tests can load this file directly.
import { isSellablePack } from "./catalog-rules.ts";
import { dataDescriptionLength, summaryText } from "./description.ts";
import { siteName } from "./seo.ts";
import type { Product } from "./types.ts";
import type { VariantEntry } from "./variants.ts";

const context = "https://schema.org";
/** The name in the header and on social media. */
const alternateName = "ascii_shop";

const absolute = (origin: URL, path: string) => new URL(path, origin).href;

/**
 * JSON for a script element. Product texts come from the admin: without the
 * escapes "</script>" in one of them would end the element.
 */
export function jsonLdText(data: unknown) {
  return JSON.stringify(data).replace(
    /[<>&\u2028\u2029]/g,
    (character) =>
      `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

/** Levels without a page of their own (a hidden category) are left out. */
export function breadcrumbData(
  origin: URL,
  trail: readonly { name: string; path?: string }[],
) {
  return {
    "@context": context,
    "@type": "BreadcrumbList",
    itemListElement: trail
      .filter((level) => level.path !== undefined)
      .map(({ name, path }, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name,
        item: absolute(origin, path!),
      })),
  };
}

type Input = {
  origin: URL;
  primary: Product;
  /** Empty for a scene without a variant group. */
  variants: readonly VariantEntry[];
  /** False in maintenance mode and while checkout is stopped. */
  checkoutOpen: boolean;
  /** Preview stills of a scene, by slug. */
  images: (slug: string) => string[];
};

/** A scene the page shows a price and a buy button for. */
const onSale = (product: Product) =>
  product.available && isSellablePack(product.packages[0]);

function scene(
  { origin, checkoutOpen, images }: Input,
  product: Product,
  path: string,
) {
  const description = summaryText(product.description, dataDescriptionLength);
  return {
    "@type": "Product",
    sku: product.slug,
    name: product.name,
    ...(description ? { description } : {}),
    image: images(product.slug).map((image) => absolute(origin, image)),
    offers: {
      "@type": "Offer",
      url: absolute(origin, path),
      // As on the page: the final price including VAT.
      price: (product.packages[0].price / 100).toFixed(2),
      priceCurrency: "EUR",
      availability: `${context}/${checkoutOpen ? "InStock" : "OutOfStock"}`,
    },
  };
}

/**
 * The product data of a product page, or null when nothing on it is on sale:
 * "coming soon" shows no price, and Google accepts no product without an offer,
 * rating or review. A variant group is one ProductGroup whose variants have
 * their own preselecting address, as Google describes single-page variants.
 */
export function productData(input: Input) {
  const { origin, primary, variants } = input;
  const path = `/product/${primary.slug}`;
  if (!variants.length) {
    return onSale(primary)
      ? { "@context": context, ...scene(input, primary, path) }
      : null;
  }
  const hasVariant = variants
    .map(({ param, product }, index) => ({
      product,
      // The first variant is the page without a parameter.
      path: index ? `${path}?variant=${param}` : path,
    }))
    .filter(({ product }) => onSale(product))
    .map((entry) => scene(input, entry.product, entry.path));
  if (!hasVariant.length) return null;
  const description = summaryText(primary.description, dataDescriptionLength);
  return {
    "@context": context,
    "@type": "ProductGroup",
    productGroupID: primary.slug,
    name: primary.groupName ?? primary.name,
    ...(description ? { description } : {}),
    url: absolute(origin, path),
    hasVariant,
  };
}

/** Site name and shop identity, for the home page only. */
export function homeData(origin: URL, profiles: readonly string[]) {
  const identity = {
    name: siteName,
    alternateName,
    url: absolute(origin, "/"),
  };
  return [
    { "@context": context, "@type": "WebSite", ...identity },
    {
      "@context": context,
      "@type": "OnlineStore",
      ...identity,
      logo: absolute(origin, "/apple-icon.png"),
      sameAs: profiles,
    },
  ];
}
