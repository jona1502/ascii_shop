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
  { todo: true },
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
  { todo: true },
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
  { todo: true },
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
  { todo: true },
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
  { todo: true },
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
    const { slug: _slug, ...withoutSlug } = valid();
    assert.equal(parseSceneInput(withoutSlug, "create").ok, false);
  },
);

test(
  "An update never carries a slug and only touches the fields sent",
  { todo: true },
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
