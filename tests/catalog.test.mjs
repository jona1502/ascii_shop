import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Same order as content/products/index.ts: it becomes the listing order.
const order = [
  "aurora",
  "campfire",
  "underwater",
  "cologne",
  "cologne_day",
  "bielefeld",
  "nyc",
  "fc_koeln",
  "arminia",
];
const scenes = await Promise.all(
  order.map(async (slug) =>
    JSON.parse(
      await readFile(
        new URL(`../content/products/${slug}.json`, import.meta.url),
        "utf8",
      ),
    ),
  ),
);
const categoryNames = {
  nature: "Nature",
  cities: "Cities",
  football: "Football",
};
const row = (rows, slug) => rows.products.find((p) => p.slug === slug);

/** Shapes import rows like the database loader returns them. */
function asDbRows(imported, pick = () => true) {
  return imported.products.filter(pick).map((product) => ({
    slug: product.slug,
    name: product.name,
    description: product.description,
    status: product.status,
    price: product.price,
    currency: product.currency,
    groupName: product.groupName,
    variantLabel: product.variantLabel,
    sortOrder: product.sortOrder,
    featured: product.featured,
    category: { slug: product.category },
    primary: product.variantOf ? { slug: product.variantOf } : null,
    files: product.files.map((key, sortOrder) => ({ key, sortOrder })),
  }));
}

test(
  "Import maps every JSON scene to one product row",
  { todo: true },
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    const imported = importCatalog(scenes, categoryNames);
    assert.deepEqual(
      imported.products.map((p) => p.slug),
      order,
    );
    assert.deepEqual(
      imported.products.map((p) => p.sortOrder),
      order.map((_, index) => index),
    );
    for (const product of imported.products) {
      assert.equal(product.price, 300, product.slug);
      assert.equal(product.currency, "eur", product.slug);
      assert.equal(product.featured, false, product.slug);
      assert.equal(product.files.length, 6, product.slug);
    }
    const aurora = scenes[0];
    assert.deepEqual(row(imported, "aurora").files, aurora.packages[0].files);
    assert.equal(row(imported, "aurora").category, "nature");
  },
);

test(
  "Import turns available:false into COMING_SOON and everything else into LIVE",
  { todo: true },
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    const imported = importCatalog(scenes, categoryNames);
    for (const product of imported.products)
      assert.equal(
        product.status,
        ["fc_koeln", "arminia"].includes(product.slug)
          ? "COMING_SOON"
          : "LIVE",
        product.slug,
      );
  },
);

test(
  "Import keeps the Cologne variant group with labels and a primary",
  { todo: true },
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    const imported = importCatalog(scenes, categoryNames);
    const night = row(imported, "cologne");
    const day = row(imported, "cologne_day");
    assert.equal(night.groupName, "Cologne");
    assert.equal(night.variantOf, null);
    assert.equal(night.variantLabel, "Night");
    assert.equal(day.variantOf, "cologne");
    assert.equal(day.variantLabel, "Day");
    assert.equal(day.groupName, null);
    assert.equal(row(imported, "nyc").variantLabel, null);
    assert.equal(row(imported, "nyc").variantOf, null);
  },
);

test(
  "Import lists the categories in display order",
  { todo: true },
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    assert.deepEqual(importCatalog(scenes, categoryNames).categories, [
      { slug: "nature", name: "Nature", sortOrder: 0 },
      { slug: "cities", name: "Cities", sortOrder: 1 },
      { slug: "football", name: "Football", sortOrder: 2 },
    ]);
  },
);

test(
  "Import is pure: the same input gives the same rows and is not mutated",
  { todo: true },
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    const before = structuredClone(scenes);
    assert.deepEqual(
      importCatalog(scenes, categoryNames),
      importCatalog(scenes, categoryNames),
    );
    assert.deepEqual(scenes, before);
  },
);

test(
  "Import rejects invalid scenes",
  { todo: true },
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    const aurora = scenes[0];
    const bad = (change, message) =>
      assert.throws(
        () => importCatalog([{ ...aurora, ...change }], categoryNames),
        message,
      );
    bad({ category: "unknown" }, /category/i);
    bad({ packages: [] }, /package/i);
    bad(
      { packages: [aurora.packages[0], aurora.packages[0]] },
      /package/i,
    );
    bad({ packages: [{ ...aurora.packages[0], id: "other" }] }, /package/i);
    bad({ packages: [{ ...aurora.packages[0], price: 0 }] }, /price/i);
    bad({ packages: [{ ...aurora.packages[0], price: 2.5 }] }, /price/i);
    bad({ variantOf: "missing" }, /variant/i);
    bad({ variants: [{ slug: "missing", label: "X" }] }, /variant/i);
    assert.throws(
      () => importCatalog([aurora, aurora], categoryNames),
      /duplicate/i,
    );
  },
);

test(
  "Rows map back to the domain products the shop already uses",
  { todo: true },
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    const { buildProducts } = await import("../lib/catalog-map.ts");
    const products = buildProducts(asDbRows(importCatalog(scenes, categoryNames)));
    // Same shape as the JSON scenes, with `available` derived from the status.
    assert.deepEqual(products, scenes);
  },
);

test(
  "Products are ordered by sortOrder and files by their own order",
  { todo: true },
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    const { buildProducts } = await import("../lib/catalog-map.ts");
    const rows = asDbRows(importCatalog(scenes, categoryNames)).reverse();
    rows[0].files.reverse();
    const products = buildProducts(rows);
    assert.deepEqual(
      products.map((p) => p.slug),
      order,
    );
    assert.deepEqual(
      products.at(-1).packages[0].files,
      scenes[0].packages[0].files,
    );
  },
);

test(
  "Only COMING_SOON scenes are unavailable; hidden group members drop out of the variants",
  { todo: true },
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    const { buildProducts } = await import("../lib/catalog-map.ts");
    const imported = importCatalog(scenes, categoryNames);
    const all = buildProducts(asDbRows(imported));
    assert.deepEqual(
      all.filter((p) => !p.available).map((p) => p.slug),
      ["fc_koeln", "arminia"],
    );
    const withoutDay = buildProducts(
      asDbRows(imported, (p) => p.slug !== "cologne_day"),
    );
    const cologne = withoutDay.find((p) => p.slug === "cologne");
    // A group of one is no group: the product page shows no variant switch.
    assert.equal(cologne.variants, undefined);
    assert.ok(!("variants" in cologne));
  },
);
