import test from "node:test";
import assert from "node:assert/strict";

const valid = (change = {}) => ({
  slug: "northern_lights",
  name: "Northern Lights",
  description: "Green ribbons of light.",
  category: "nature",
  price: "3.00",
  status: "DRAFT",
  featured: false,
  sortOrder: "4",
  groupName: "",
  variantLabel: "",
  primary: "",
  ...change,
});

test(
  "Slugs allow lowercase letters, digits and underscores only",
  async () => {
    const { slugError } = await import("../lib/catalog-admin.ts");
    for (const slug of ["aurora", "cologne_day", "scene_2", "a"])
      assert.equal(slugError(slug), null, slug);
    for (const slug of [
      "",
      "Aurora",
      "north-lights",
      "north lights",
      "a/b",
      "../x",
      "ümlaut",
      "a".repeat(65),
      "new",
      42,
      null,
      undefined,
    ])
      assert.equal(typeof slugError(slug), "string", String(slug));
  },
);

test(
  "A price in EUR becomes positive integer cents",
  async () => {
    const { parseEuroPrice, formatEuroInput } = await import(
      "../lib/catalog-admin.ts"
    );
    assert.equal(parseEuroPrice("3"), 300);
    assert.equal(parseEuroPrice("3.5"), 350);
    assert.equal(parseEuroPrice("3,50"), 350);
    assert.equal(parseEuroPrice(" 12.99 "), 1299);
    assert.equal(parseEuroPrice("0.01"), 1);
    assert.equal(parseEuroPrice(2.9), 290);
    // 19.99 * 100 is 1998.9999999999998 in floating point.
    assert.equal(parseEuroPrice("19.99"), 1999);
    for (const input of [
      "0",
      "0.00",
      "-1",
      "3.001",
      "abc",
      "",
      "1e3",
      "3 EUR",
      "1.234,50",
      "100000",
      NaN,
      Infinity,
      null,
      undefined,
      {},
    ])
      assert.equal(parseEuroPrice(input), null, String(input));
    assert.equal(formatEuroInput(300), "3.00");
    assert.equal(formatEuroInput(1999), "19.99");
    assert.equal(formatEuroInput(5), "0.05");
  },
);

test(
  "A new scene is parsed and trimmed; the price is stored in cents",
  async () => {
    const { parseSceneInput } = await import("../lib/catalog-admin.ts");
    const result = parseSceneInput(
      valid({ name: "  Northern Lights ", sortOrder: "" }),
      "create",
    );
    assert.deepEqual(result, {
      ok: true,
      value: {
        slug: "northern_lights",
        name: "Northern Lights",
        description: "Green ribbons of light.",
        category: "nature",
        price: 300,
        status: "DRAFT",
        featured: false,
        sortOrder: undefined,
        groupName: null,
        variantLabel: null,
        primary: null,
      },
    });
    const explicit = parseSceneInput(valid({ sortOrder: "4" }), "create");
    assert.equal(explicit.ok && explicit.value.sortOrder, 4);
  },
);

test(
  "Invalid fields are reported per field and nothing is accepted",
  async () => {
    const { parseSceneInput } = await import("../lib/catalog-admin.ts");
    const result = parseSceneInput(
      {
        slug: "Bad Slug",
        name: " ",
        description: 5,
        category: "",
        price: "0",
        status: "PUBLISHED",
        featured: "yes",
        sortOrder: "1.5",
        groupName: "x".repeat(81),
        variantLabel: "x".repeat(41),
        primary: "Not A Slug",
      },
      "create",
    );
    assert.equal(result.ok, false);
    assert.deepEqual(Object.keys(result.errors).sort(), [
      "category",
      "description",
      "featured",
      "groupName",
      "name",
      "price",
      "primary",
      "slug",
      "sortOrder",
      "status",
      "variantLabel",
    ]);
    for (const message of Object.values(result.errors))
      assert.ok(message.length > 0);
  },
);

test(
  "Every status is accepted; the slug is required on create",
  async () => {
    const { parseSceneInput, productStatuses } = await import(
      "../lib/catalog-admin.ts"
    );
    assert.deepEqual([...productStatuses], [
      "DRAFT",
      "COMING_SOON",
      "LIVE",
      "ARCHIVED",
    ]);
    for (const status of productStatuses) {
      const result = parseSceneInput(valid({ status }), "create");
      assert.equal(result.ok && result.value.status, status);
    }
    const withoutSlug = valid();
    delete withoutSlug.slug;
    assert.equal(parseSceneInput(withoutSlug, "create").ok, false);
  },
);

test(
  "An update never carries a slug and only touches the fields sent",
  async () => {
    const { parseSceneInput } = await import("../lib/catalog-admin.ts");
    assert.deepEqual(parseSceneInput({ featured: true }, "update"), {
      ok: true,
      value: { featured: true },
    });
    assert.deepEqual(parseSceneInput({}, "update"), { ok: true, value: {} });
    const full = parseSceneInput(valid({ slug: "other_slug" }), "update");
    assert.equal(full.ok, true);
    assert.equal(Object.hasOwn(full.value, "slug"), false);
    assert.equal(full.value.price, 300);
    const cleared = parseSceneInput(
      { groupName: "", variantLabel: null, primary: "" },
      "update",
    );
    assert.deepEqual(cleared.value, {
      groupName: null,
      variantLabel: null,
      primary: null,
    });
    assert.equal(parseSceneInput({ price: "-3" }, "update").ok, false);
    assert.equal(parseSceneInput({ name: "" }, "update").ok, false);
    assert.equal(parseSceneInput({ status: "nope" }, "update").ok, false);
  },
);

test(
  "LIVE needs a sellable pack, other statuses never do",
  { todo: true },
  async () => {
    const { liveBlocker } = await import("../lib/catalog-admin.ts");
    assert.equal(liveBlocker("LIVE", { fileCount: 2, sellable: true }), null);
    assert.match(
      liveBlocker("LIVE", { fileCount: 0, sellable: false }),
      /at least one file/i,
    );
    assert.match(
      liveBlocker("LIVE", { fileCount: 3, sellable: false }),
      /price/i,
    );
    for (const status of ["DRAFT", "COMING_SOON", "ARCHIVED"])
      assert.equal(
        liveBlocker(status, { fileCount: 0, sellable: false }),
        null,
        status,
      );
  },
);

test(
  "A scene with orders or variants cannot be deleted",
  { todo: true },
  async () => {
    const { deleteBlocker, removeFileBlocker } = await import(
      "../lib/catalog-admin.ts"
    );
    assert.equal(deleteBlocker({ orderCount: 0, variantCount: 0 }), null);
    assert.match(
      deleteBlocker({ orderCount: 2, variantCount: 0 }),
      /archive/i,
    );
    assert.match(
      deleteBlocker({ orderCount: 0, variantCount: 1 }),
      /variants/i,
    );
    // The last file of a live scene stays, otherwise the scene sells nothing.
    assert.match(
      removeFileBlocker({ status: "LIVE", fileCount: 1 }),
      /at least one file/i,
    );
    assert.equal(removeFileBlocker({ status: "LIVE", fileCount: 2 }), null);
    assert.equal(removeFileBlocker({ status: "DRAFT", fileCount: 1 }), null);
  },
);

test(
  "Variant links need an existing primary that is no variant itself",
  { todo: true },
  async () => {
    const { variantProblems } = await import("../lib/catalog-admin.ts");
    const others = [
      { slug: "cologne", primary: null },
      { slug: "cologne_day", primary: "cologne" },
      { slug: "nyc", primary: null },
    ];
    const check = (scene) =>
      variantProblems({ variantLabel: "Day", ...scene }, others);
    assert.equal(check({ slug: "bielefeld", primary: null }), null);
    assert.equal(check({ slug: "bielefeld", primary: "cologne" }), null);
    assert.match(check({ slug: "cologne", primary: "cologne" }), /own primary/i);
    assert.match(check({ slug: "bielefeld", primary: "ghost" }), /not found/i);
    assert.match(
      check({ slug: "bielefeld", primary: "cologne_day" }),
      /itself a variant/i,
    );
    // cologne has a variant, so it cannot become one.
    assert.match(
      check({ slug: "cologne", primary: "nyc" }),
      /has variants/i,
    );
    assert.match(
      variantProblems({ slug: "nyc2", primary: "nyc", variantLabel: null }, others),
      /label/i,
    );
    // Editing a scene does not count its own row as "another" scene.
    assert.equal(
      check({ slug: "cologne_day", primary: "cologne" }),
      null,
    );
  },
);

test(
  "Moving a scene swaps it with its neighbour and renumbers ties",
  { todo: true },
  async () => {
    const { moveInOrder } = await import("../lib/catalog-admin.ts");
    const items = [
      { slug: "a", sortOrder: 0 },
      { slug: "b", sortOrder: 1 },
      { slug: "c", sortOrder: 2 },
    ];
    assert.deepEqual(moveInOrder(items, "b", "up"), [
      { slug: "b", sortOrder: 0 },
      { slug: "a", sortOrder: 1 },
    ]);
    assert.deepEqual(moveInOrder(items, "b", "down"), [
      { slug: "c", sortOrder: 1 },
      { slug: "b", sortOrder: 2 },
    ]);
    assert.deepEqual(moveInOrder(items, "a", "up"), []);
    assert.deepEqual(moveInOrder(items, "c", "down"), []);
    assert.deepEqual(moveInOrder(items, "zzz", "up"), []);
    // Equal and gappy sort orders: the order is (sortOrder, slug).
    const messy = [
      { slug: "x", sortOrder: 5 },
      { slug: "y", sortOrder: 5 },
      { slug: "z", sortOrder: 9 },
    ];
    assert.deepEqual(moveInOrder(messy, "y", "up"), [
      { slug: "y", sortOrder: 0 },
      { slug: "x", sortOrder: 1 },
      { slug: "z", sortOrder: 2 },
    ]);
  },
);

test(
  "The list filter accepts known statuses and category slugs only",
  { todo: true },
  async () => {
    const { parseCatalogFilter } = await import("../lib/catalog-admin.ts");
    assert.deepEqual(parseCatalogFilter({}), { status: null, category: null });
    assert.deepEqual(
      parseCatalogFilter({ status: "LIVE", category: "nature" }),
      { status: "LIVE", category: "nature" },
    );
    assert.deepEqual(
      parseCatalogFilter({ status: "bogus", category: "x y;drop" }),
      { status: null, category: null },
    );
    assert.deepEqual(parseCatalogFilter({ status: ["DRAFT", "LIVE"] }), {
      status: "DRAFT",
      category: null,
    });
  },
);
