import test from "node:test";
import assert from "node:assert/strict";

const product = (change = {}) => ({
  slug: "aurora",
  name: "Northern Lights",
  description: "",
  category: "nature",
  available: true,
  packages: [{ id: "komplett", name: "Wallpaper pack", price: 300, files: ["a.mp4"] }],
  ...change,
});
const withPack = (change) => [
  {
    id: "komplett",
    name: "Wallpaper pack",
    price: 300,
    files: ["a.mp4"],
    ...change,
  },
];

test(
  "Only LIVE and COMING_SOON scenes are visible; only LIVE is purchasable",
  { todo: true },
  async () => {
    const { isVisibleStatus, isPurchasableStatus, visibleStatuses } =
      await import("../lib/catalog-rules.ts");
    const visible = { DRAFT: false, COMING_SOON: true, LIVE: true, ARCHIVED: false };
    const purchasable = { DRAFT: false, COMING_SOON: false, LIVE: true, ARCHIVED: false };
    for (const status of Object.keys(visible)) {
      assert.equal(isVisibleStatus(status), visible[status], status);
      assert.equal(isPurchasableStatus(status), purchasable[status], status);
    }
    assert.deepEqual([...visibleStatuses].sort(), ["COMING_SOON", "LIVE"]);
  },
);

test(
  "A pack is sellable only with files and a positive safe integer price",
  { todo: true },
  async () => {
    const { isSellablePack } = await import("../lib/catalog-rules.ts");
    assert.equal(isSellablePack({ price: 300, files: ["a.mp4"] }), true);
    assert.equal(isSellablePack({ price: 300, files: [] }), false);
    assert.equal(isSellablePack({ price: 0, files: ["a.mp4"] }), false);
    assert.equal(isSellablePack({ price: -5, files: ["a.mp4"] }), false);
    assert.equal(isSellablePack({ price: 2.5, files: ["a.mp4"] }), false);
    assert.equal(isSellablePack({ price: NaN, files: ["a.mp4"] }), false);
    assert.equal(isSellablePack({ price: 2 ** 53, files: ["a.mp4"] }), false);
  },
);

test(
  "Entries resolve in order against one catalog; unsellable ones give null",
  { todo: true },
  async () => {
    const { resolveEntries } = await import("../lib/catalog-rules.ts");
    const catalog = [
      product(),
      product({ slug: "soon", available: false }),
      product({ slug: "empty", packages: withPack({ files: [] }) }),
      product({ slug: "free", packages: withPack({ price: 0 }) }),
    ];
    const entries = [
      { scene: "soon", package: "komplett" },
      { scene: "aurora", package: "komplett" },
      { scene: "aurora", package: "other" },
      { scene: "missing", package: "komplett" },
      { scene: "empty", package: "komplett" },
      { scene: "free", package: "komplett" },
    ];
    const resolved = resolveEntries(catalog, entries);
    assert.equal(resolved.length, entries.length);
    assert.deepEqual(
      resolved.map((item) => item?.product.slug ?? null),
      [null, "aurora", null, null, null, null],
    );
    assert.equal(resolved[1].entry, entries[1]);
    assert.equal(resolved[1].plan.price, 300);
    assert.deepEqual(resolveEntries(catalog, []), []);
  },
);

test(
  "File keys: plain names only, no separators or dot segments",
  { todo: true },
  async () => {
    const { isValidFileKey } = await import("../lib/catalog-import.ts");
    for (const ok of ["aurora-1920x1080.mp4", "a_b.c-d", "A1", "x".repeat(128)])
      assert.equal(isValidFileKey(ok), true, ok);
    for (const bad of [
      "",
      "x".repeat(129),
      "a/b.mp4",
      "../a.mp4",
      "a..b",
      "..",
      ".",
      "a b",
      "a\\b",
      "a\nb",
      "ä.mp4",
      42,
      null,
    ])
      assert.equal(isValidFileKey(bad), false, String(bad));
  },
);

test(
  "Import rejects scenes with an invalid file key",
  { todo: true },
  async () => {
    const { importCatalog } = await import("../lib/catalog-import.ts");
    const scene = {
      slug: "aurora",
      name: "A",
      description: "",
      category: "nature",
      available: true,
      packages: [{ id: "komplett", name: "P", price: 300, files: ["../x.mp4"] }],
    };
    assert.throws(() => importCatalog([scene], { nature: "Nature" }), /file/i);
  },
);

test(
  "A variant whose primary is not visible is hidden too",
  { todo: true },
  async () => {
    const { buildProducts } = await import("../lib/catalog-map.ts");
    const row = (slug, primary = null) => ({
      slug,
      name: slug,
      description: "",
      status: "LIVE",
      price: 300,
      groupName: null,
      variantLabel: primary ? "Day" : "Night",
      sortOrder: 0,
      category: { slug: "cities" },
      primary: primary ? { slug: primary } : null,
      files: [{ key: "a.mp4", sortOrder: 0 }],
    });
    assert.deepEqual(
      buildProducts([row("cologne_day", "cologne"), row("nyc")]).map((p) => p.slug),
      ["nyc"],
    );
    // For paid orders the primary may be missing on purpose.
    assert.deepEqual(
      buildProducts([row("cologne_day", "cologne")], {
        requirePrimary: false,
      }).map((p) => p.slug),
      ["cologne_day"],
    );
  },
);
