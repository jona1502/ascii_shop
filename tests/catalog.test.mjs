import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { asDbRows } from "./helpers/db-rows.mjs";

// order.json fixes the listing order and with it the sort order in the DB.
const order = JSON.parse(
  await readFile(new URL("../content/products/order.json", import.meta.url), "utf8"),
);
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

test(
  "Import maps every JSON scene to one product row",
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
      assert.equal(product.files.length, 10, product.slug);
    }
    const aurora = scenes[0];
    assert.deepEqual(row(imported, "aurora").files, aurora.packages[0].files);
    assert.equal(row(imported, "aurora").category, "nature");
  },
);

test(
  "Import keeps the football scenes as drafts and puts everything else on sale",
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    const imported = importCatalog(scenes, categoryNames);
    for (const product of imported.products)
      assert.equal(
        product.status,
        ["fc_koeln", "arminia"].includes(product.slug)
          ? "DRAFT"
          : "LIVE",
        product.slug,
      );
    const status = (change) =>
      importCatalog([{ ...scenes[0], ...change }], categoryNames).products[0]
        .status;
    assert.equal(status({ available: false }), "COMING_SOON");
    assert.equal(status({ available: true, draft: true }), "DRAFT");
  },
);

test(
  "Import keeps the Cologne variant group with labels and a primary",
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
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    assert.deepEqual(importCatalog(scenes, categoryNames).categories, [
      { slug: "nature", name: "Nature", sortOrder: 0, coverScene: null },
      { slug: "cities", name: "Cities", sortOrder: 1, coverScene: null },
      { slug: "football", name: "Football", sortOrder: 2, coverScene: null },
    ]);
    const covers = importCatalog(scenes, categoryNames, { cities: "nyc" });
    assert.equal(covers.categories[1].coverScene, "nyc");
  },
);

test(
  "Import is pure: the same input gives the same rows and is not mutated",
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
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    const { buildProducts } = await import("../lib/catalog-map.ts");
    const products = buildProducts(asDbRows(importCatalog(scenes, categoryNames)));
    // Same shape as the JSON scenes, with `available` derived from the status.
    const shown = scenes.map((scene) => {
      const copy = { ...scene };
      delete copy.draft;
      return copy;
    });
    assert.deepEqual(products, shown);
  },
);

test(
  "Products are ordered by sortOrder and files by their own order",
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
      scenes.at(-1).packages[0].files,
    );
  },
);

test(
  "Only the football scenes are unavailable; hidden group members drop out of the variants",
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

test("order.json lists every scene file exactly once", async () => {
  const files = (await readdir(new URL("../content/products/", import.meta.url)))
    .filter((f) => f.endsWith(".json") && f !== "order.json")
    .map((f) => f.replace(/\.json$/, ""));
  assert.deepEqual([...order].sort(), files.sort());
  assert.equal(new Set(order).size, order.length);
});

test(
  "Import carries the featured flag; the shipped scenes fill the Popular list",
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    const imported = importCatalog(scenes, categoryNames);
    assert.deepEqual(
      imported.products.filter((p) => p.featured).map((p) => p.slug).sort(),
      ["aurora", "campfire", "cologne", "nyc", "sakura", "underwater"],
    );
    const plain = { ...scenes[0], featured: undefined };
    assert.equal(importCatalog([plain], categoryNames).products[0].featured, false);
    assert.equal(
      importCatalog([{ ...plain, featured: true }], categoryNames).products[0].featured,
      true,
    );
  },
);

test(
  "The featured defaults migration lists the scenes featured back then",
  async () => {
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync(
      new URL(
        "../prisma/migrations/20261220170000_featured_defaults/migration.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const slugs = [...sql.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]).sort();
    assert.deepEqual(slugs, ["aurora", "campfire", "cologne", "nyc", "underwater"]);
    assert.match(sql, /UPDATE "Product" SET featured = true/);
  },
);
