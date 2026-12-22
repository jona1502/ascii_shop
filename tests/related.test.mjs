import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/related.ts");
const scene = (slug, category, change = {}) => ({
  slug,
  name: slug,
  description: "",
  category,
  available: true,
  packages: [],
  ...change,
});

const catalog = [
  scene("cologne", "cities"),
  scene("cologne_day", "cities", { variantOf: "cologne" }),
  scene("aurora", "nature"),
  scene("nyc", "cities", { available: false }),
  scene("bielefeld", "cities"),
  scene("campfire", "nature", { available: false }),
  scene("underwater", "nature"),
];
const slugs = (list) => list.map((product) => product.slug);

test("Related scenes come from the same category first, purchasable ones ahead", { todo: true }, async () => {
  const { relatedScenes } = await load();
  assert.deepEqual(slugs(relatedScenes(catalog, "cologne")), [
    "bielefeld",
    "nyc",
    "aurora",
  ]);
  assert.deepEqual(slugs(relatedScenes(catalog, "aurora")), [
    "underwater",
    "campfire",
    "cologne",
  ]);
});

test("Related scenes skip the scene itself and folded variants", { todo: true }, async () => {
  const { relatedScenes } = await load();
  const all = slugs(relatedScenes(catalog, "bielefeld", 20));
  assert.equal(all.includes("bielefeld"), false);
  assert.equal(all.includes("cologne_day"), false);
  assert.equal(all.length, 5);
  assert.deepEqual(relatedScenes([catalog[2]], "aurora"), []);
  assert.deepEqual(relatedScenes(catalog, "unknown").length, 3);
});
