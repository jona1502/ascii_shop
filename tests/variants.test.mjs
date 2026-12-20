import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { asDbRows } from "./helpers/db-rows.mjs";
import {
  listingProducts,
  getVariantGroup,
  variantParam,
  pickVariant,
} from "../lib/variants.ts";

const directory = new URL("../content/products/", import.meta.url);
const files = (await readdir(directory)).filter((f) => f.endsWith(".json") && f !== "order.json");
const catalog = await Promise.all(
  files.map(async (f) =>
    JSON.parse(await readFile(new URL(f, directory), "utf8")),
  ),
);
const bySlug = (slug) => catalog.find((p) => p.slug === slug);

test("Cologne is the primary product with Night and Day variants", () => {
  const cologne = bySlug("cologne");
  assert.deepEqual(
    cologne.variants.map((v) => [v.slug, v.label]),
    [
      ["cologne", "Night"],
      ["cologne_day", "Day"],
    ],
  );
  assert.equal(bySlug("cologne_day").variantOf, "cologne");
});

test("Every variant points at an existing scene and group members agree", () => {
  for (const product of catalog) {
    for (const variant of product.variants ?? []) {
      const member = bySlug(variant.slug);
      assert.ok(member, variant.slug);
      assert.equal(member.category, product.category);
      if (variant.slug !== product.slug)
        assert.equal(member.variantOf, product.slug);
    }
    if (product.variantOf)
      assert.ok(
        bySlug(product.variantOf)?.variants?.some(
          (v) => v.slug === product.slug,
        ),
        product.slug,
      );
  }
});

test("Listings show one card per variant group", () => {
  const cities = listingProducts(
    catalog.filter((p) => p.category === "cities"),
  ).map((p) => p.slug);
  assert.ok(cities.includes("cologne"));
  assert.ok(!cities.includes("cologne_day"));
  assert.equal(listingProducts(catalog).length, catalog.length - 1);
});

test("The group resolves to full products and day stays purchasable", () => {
  const group = getVariantGroup(catalog, bySlug("cologne"));
  assert.deepEqual(
    group.map((v) => [v.product.slug, v.param]),
    [
      ["cologne", "night"],
      ["cologne_day", "day"],
    ],
  );
  assert.equal(group[1].product.name, "Cologne by Day");
  assert.deepEqual(getVariantGroup(catalog, bySlug("nyc")), []);
});

test("The variant query parameter selects a variant and defaults to night", () => {
  const group = getVariantGroup(catalog, bySlug("cologne"));
  assert.equal(variantParam("Day"), "day");
  assert.equal(pickVariant(group, "day").product.slug, "cologne_day");
  assert.equal(pickVariant(group, "night").product.slug, "cologne");
  assert.equal(pickVariant(group, undefined).product.slug, "cologne");
  assert.equal(pickVariant(group, "bogus").product.slug, "cologne");
});

test("Variant helpers give the same result on products mapped from database rows", async () => {
  const { importCatalog } = await import("../lib/catalog-import.ts");
  const { buildProducts } = await import("../lib/catalog-map.ts");
  const names = { nature: "Nature", cities: "Cities", football: "Football" };
  const mapped = buildProducts(asDbRows(importCatalog(catalog, names)));
  assert.deepEqual(
    listingProducts(mapped).map((p) => p.slug),
    listingProducts(catalog).map((p) => p.slug),
  );
  const group = getVariantGroup(mapped, mapped.find((p) => p.slug === "cologne"));
  assert.deepEqual(
    group.map((v) => [v.product.slug, v.param]),
    [
      ["cologne", "night"],
      ["cologne_day", "day"],
    ],
  );
  assert.equal(pickVariant(group, "day").product.slug, "cologne_day");
});
