import test from "node:test";
import assert from "node:assert/strict";
import { asDbRows } from "./helpers/db-rows.mjs";

const scene = (slug, change = {}) => ({
  slug,
  name: slug.toUpperCase(),
  description: "",
  category: "nature",
  available: true,
  packages: [{ id: "komplett", name: "Wallpaper pack", price: 300, files: ["a.mp4"] }],
  ...change,
});

test(
  "The hero shows the first featured live scene, else the first live scene",
  async () => {
    const { homeSelection } = await import("../lib/catalog-home.ts");
    const catalog = [
      scene("a"),
      scene("b", { featured: true }),
      scene("c", { featured: true }),
    ];
    assert.equal(homeSelection(catalog).hero?.slug, "b");
    assert.equal(homeSelection(catalog.map((s) => ({ ...s, featured: false }))).hero?.slug, "a");
    // Scenes that cannot be bought never become the hero.
    const soon = [scene("a", { available: false, featured: true }), scene("b")];
    assert.equal(homeSelection(soon).hero?.slug, "b");
    assert.equal(homeSelection([]).hero, undefined);
    assert.equal(
      homeSelection([scene("a", { available: false })]).hero,
      undefined,
    );
  },
);

test(
  "New lists the first live scenes in order; Popular lists the featured ones",
  async () => {
    const { homeSelection } = await import("../lib/catalog-home.ts");
    const catalog = [
      scene("a"),
      scene("b", { featured: true }),
      scene("soon", { available: false, featured: true }),
      scene("c"),
      scene("d", { featured: true }),
      scene("e"),
    ];
    const { fresh, popular } = homeSelection(catalog);
    assert.deepEqual(fresh.map((p) => p.slug), ["a", "b", "c", "d"]);
    assert.deepEqual(popular.map((p) => p.slug), ["b", "d"]);
    assert.deepEqual(homeSelection([scene("a")]).popular, []);
  },
);

test("New shows four scenes, Popular five", async () => {
  const { homeSelection } = await import("../lib/catalog-home.ts");
  const catalog = ["a", "b", "c", "d", "e", "f"].map((slug) =>
    scene(slug, { featured: true }),
  );
  const { fresh, popular } = homeSelection(catalog);
  assert.deepEqual(fresh.map((p) => p.slug), ["a", "b", "c", "d"]);
  assert.deepEqual(popular.map((p) => p.slug), ["a", "b", "c", "d", "e"]);
});

test(
  "Variants are shown as their primary scene, once",
  async () => {
    const { homeSelection } = await import("../lib/catalog-home.ts");
    const catalog = [
      scene("night", { variants: [{ slug: "night", label: "Night" }, { slug: "day", label: "Day" }] }),
      scene("other"),
      scene("day", { variantOf: "night", featured: true }),
    ];
    const { fresh, popular, hero } = homeSelection(catalog);
    assert.deepEqual(fresh.map((p) => p.slug), ["night", "other"]);
    assert.deepEqual(popular.map((p) => p.slug), ["night"]);
    assert.equal(hero?.slug, "night");
  },
);

test(
  "Rows from the database carry the featured flag into the product",
  async () => {
    const { buildProducts } = await import("../lib/catalog-map.ts");
    const imported = {
      categories: [],
      products: ["a", "b"].map((slug, sortOrder) => ({
        slug,
        name: slug,
        description: "",
        category: "nature",
        status: "LIVE",
        price: 300,
        currency: "eur",
        groupName: null,
        variantOf: null,
        variantLabel: null,
        sortOrder,
        featured: slug === "b",
        files: ["a.mp4"],
      })),
    };
    const products = buildProducts(asDbRows(imported));
    assert.equal(products[0].featured, undefined);
    assert.equal(products[1].featured, true);
  },
);

test(
  "The hero knows whether its scene is featured",
  async () => {
    const { homeSelection } = await import("../lib/catalog-home.ts");
    const catalog = [scene("a"), scene("b", { featured: true })];
    assert.equal(homeSelection(catalog).heroFeatured, true);
    assert.equal(homeSelection([scene("a")]).heroFeatured, false);
    assert.equal(homeSelection([]).heroFeatured, false);
  },
);
