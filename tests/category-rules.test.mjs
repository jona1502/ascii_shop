import test from "node:test";
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";

const rules = () => import("../lib/category-rules.ts");

const scene = (slug, category, change = {}) => ({
  slug,
  category,
  available: true,
  ...change,
});

test("A category slug is lowercase words joined by - or _", async () => {
  const { categorySlugError } = await rules();
  for (const slug of ["nature", "space-2", "night_cities"])
    assert.equal(categorySlugError(slug), null, slug);
  for (const slug of [
    "",
    "Space",
    "a b",
    "a/b",
    "..",
    "-a",
    "a-",
    "a--b",
    "ä",
    "x".repeat(65),
    undefined,
    7,
  ])
    assert.equal(typeof categorySlugError(slug), "string", String(slug));
});

test("Every top level path of the shop is a reserved slug", async () => {
  const { categorySlugError } = await rules();
  const app = await readdir(new URL("../app/", import.meta.url), {
    withFileTypes: true,
  });
  const routes = app.filter((entry) => entry.isDirectory()).map((e) => e.name);
  assert.ok(routes.includes("cart"));
  for (const slug of [...routes, "new", "previews", "backups"])
    assert.match(categorySlugError(slug) ?? "", /reserved/, slug);
});

test("Creating needs a slug and a name, the rest has defaults", async () => {
  const { parseCategoryInput } = await rules();
  assert.deepEqual(parseCategoryInput({ slug: "space", name: " Space " }, "create"), {
    ok: true,
    value: {
      slug: "space",
      name: "Space",
      description: "",
      hidden: false,
      coverScene: null,
    },
  });
  const empty = parseCategoryInput({}, "create");
  assert.equal(empty.ok, false);
  assert.deepEqual(Object.keys(empty.errors).sort(), ["name", "slug"]);
});

test("Updating validates only what is sent and never the slug", async () => {
  const { parseCategoryInput } = await rules();
  assert.deepEqual(parseCategoryInput({ slug: "other", hidden: true }, "update"), {
    ok: true,
    value: { hidden: true },
  });
  assert.deepEqual(parseCategoryInput({ coverScene: "" }, "update"), {
    ok: true,
    value: { coverScene: null },
  });
  for (const body of [
    { name: "  " },
    { name: "x".repeat(41) },
    { description: 3 },
    { description: "x".repeat(501) },
    { hidden: "yes" },
    { coverScene: "../x" },
  ])
    assert.equal(parseCategoryInput(body, "update").ok, false, JSON.stringify(body));
});

test("Only shown categories with a visible scene are listed", async () => {
  const { isListedCategory } = await rules();
  assert.equal(isListedCategory({ hidden: false, sceneCount: 1 }), true);
  assert.equal(isListedCategory({ hidden: false, sceneCount: 0 }), false);
  assert.equal(isListedCategory({ hidden: true, sceneCount: 3 }), false);
});

test("The cover is the chosen scene, else the first listed one", async () => {
  const { coverSceneOf } = await rules();
  const catalog = [
    scene("cologne_day", "cities", { variantOf: "cologne" }),
    scene("aurora", "nature"),
    scene("cologne", "cities"),
    scene("nyc", "cities"),
  ];
  const cover = (coverScene) =>
    coverSceneOf({ slug: "cities", coverScene }, catalog);
  assert.equal(cover("nyc"), "nyc");
  // A variant has its own preview and can be the cover.
  assert.equal(cover("cologne_day"), "cologne_day");
  // Hidden, deleted or moved to another category: fall back.
  assert.equal(cover("gone"), "cologne");
  assert.equal(cover("aurora"), "cologne");
  assert.equal(cover(null), "cologne");
  assert.equal(coverSceneOf({ slug: "space", coverScene: null }, catalog), undefined);
});

test("Only a category without scenes can be deleted", async () => {
  const { categoryDeleteBlocker } = await rules();
  assert.equal(categoryDeleteBlocker(0), null);
  assert.match(categoryDeleteBlocker(1), /1 scene\b.*hide/i);
  assert.match(categoryDeleteBlocker(2), /2 scenes/);
});

test("The sitemap follows the category list, including new ones", async () => {
  const { sitemapPaths } = await import("../lib/seo.ts");
  const catalog = [scene("aurora", "nature"), scene("comet", "space")];
  assert.deepEqual(sitemapPaths(catalog, ["space", "nature", "empty"]), [
    "/",
    "/category/space",
    "/category/nature",
    "/product/aurora",
    "/product/comet",
    "/install",
    "/help",
  ]);
});

test("A slug never collides with a static admin route", async () => {
  const { categorySlugError } = await rules();
  const names = [];
  for (const dir of ["../app/api/admin/categories/", "../app/admin/categories/"]) {
    const entries = await readdir(new URL(dir, import.meta.url), {
      withFileTypes: true,
    });
    names.push(
      ...entries
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith("["))
        .map((entry) => entry.name),
    );
  }
  assert.ok(names.includes("new") && names.includes("reorder"));
  for (const name of names)
    assert.match(categorySlugError(name) ?? "", /reserved/, name);
});

test("A stored cover stays selectable while it is not visible", async () => {
  const { coverChoices } = await rules();
  const scenes = [
    { slug: "aurora", name: "Aurora", status: "LIVE" },
    { slug: "campfire", name: "Campfire", status: "DRAFT" },
    { slug: "comet", name: "Comet", status: "ARCHIVED" },
  ];
  const aurora = { slug: "aurora", label: "Aurora (aurora)" };
  assert.deepEqual(coverChoices(scenes, "campfire"), {
    options: [aurora, { slug: "campfire", label: "Campfire (campfire), not visible" }],
    selected: "campfire",
  });
  assert.deepEqual(coverChoices(scenes, "aurora"), {
    options: [aurora],
    selected: "aurora",
  });
  // Moved to another category, or none chosen.
  for (const stored of ["nyc", null])
    assert.deepEqual(coverChoices(scenes, stored), {
      options: [aurora],
      selected: "",
    });
});

test("the page for custom orders is a reserved slug", { todo: true }, async () => {
  const { categorySlugError } = await import("../lib/category-rules.ts");
  assert.match(categorySlugError("custom") ?? "", /reserved/);
});
