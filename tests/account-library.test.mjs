import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/account-library.ts");
const loadPack = () => import("../lib/pack-files.ts");

const env = { STRIPE_SECRET_KEY: "sk_test_x" };
const liveEnv = { STRIPE_SECRET_KEY: "sk_live_x", STRIPE_LIVE_MODE: "true" };

const product = (slug, extra = {}) => ({
  slug,
  name: slug.toUpperCase(),
  available: true,
  packages: [{ id: "komplett", files: [`${slug}-1920x1080.mp4`, `${slug}-art.png`] }],
  ...extra,
});
const catalog = new Map(
  [
    product("aurora"),
    product("cologne", {
      groupName: "Cologne",
      variants: [
        { slug: "cologne", label: "Night" },
        { slug: "cologne_day", label: "Day" },
      ],
    }),
    product("cologne_day", { variantOf: "cologne" }),
  ].map((entry) => [entry.slug, entry]),
);
const item = (id, scene, extra = {}) => ({
  id,
  scene,
  package: "komplett",
  linkRevoked: false,
  ...extra,
});
const order = (day, items, extra = {}) => ({
  createdAt: new Date(`2026-12-${day}T12:00:00Z`),
  status: "PAID",
  stripeSessionId: "cs_test_1",
  downloadsRevokedAt: null,
  items,
  ...extra,
});

test("each file of a pack is named by use and size", { todo: true }, async () => {
  const { packDownloads } = await loadPack();
  const files = ["a-3840x2160.mp4", "a-1920x1080.mp4", "a-art.png", "a-3440x1440.png", "b.zip"];
  assert.deepEqual(
    packDownloads(files).map(({ title, entries }) => [title, ...entries.map((e) => `${e.label}=${e.file}`)]),
    [
      ["Live wallpaper", "Full HD=a-1920x1080.mp4", "4K=a-3840x2160.mp4"],
      ["Still wallpaper", "Ultrawide=a-3440x1440.png"],
      ["Square version", "Still image=a-art.png"],
      ["Extras", "b.zip=b.zip"],
    ],
  );
});

test("a scene bought twice has one card, from the newest order", { todo: true }, async () => {
  const { libraryCards } = await load();
  const cards = libraryCards(
    [order("01", [item("old", "aurora")]), order("05", [item("new", "aurora")])],
    catalog,
    env,
  );
  assert.equal(cards.length, 1);
  assert.deepEqual(cards[0].scenes.map((s) => s.itemId), ["new"]);
});

test("day and night are one card with a variant each, in shop order", { todo: true }, async () => {
  const { libraryCards } = await load();
  const cards = libraryCards(
    [order("01", [item("d", "cologne_day"), item("n", "cologne")])],
    catalog,
    env,
  );
  assert.equal(cards.length, 1);
  assert.equal(cards[0].name, "Cologne");
  assert.deepEqual(cards[0].scenes.map((s) => [s.slug, s.label]), [
    ["cologne", "Night"],
    ["cologne_day", "Day"],
  ]);
  const single = libraryCards([order("01", [item("d", "cologne_day")])], catalog, env);
  assert.equal(single[0].name, "COLOGNE_DAY");
  assert.equal(single[0].scenes.length, 1);
});

test("only orders that may be downloaded count", { todo: true }, async () => {
  const { libraryCards } = await load();
  const none = (orders, mode = env) => assert.deepEqual(libraryCards(orders, catalog, mode), []);
  for (const status of ["PENDING", "REFUNDED", "DISPUTED"])
    none([order("01", [item("a", "aurora")], { status })]);
  none([order("01", [item("a", "aurora")])], liveEnv);
  none([order("01", [item("a", "aurora")], { downloadsRevokedAt: new Date() })]);
  none([order("01", [item("a", "aurora", { linkRevoked: true })])]);
  // An older purchase still works when the newer one is blocked.
  const cards = libraryCards(
    [
      order("01", [item("old", "aurora")]),
      order("05", [item("new", "aurora")], { status: "REFUNDED" }),
    ],
    catalog,
    env,
  );
  assert.equal(cards[0].scenes[0].itemId, "old");
});

test("the account download rule", { todo: true }, async () => {
  const { accountRefusal, accountQuotaKey, accountWindowDays, orderReference } = await load();
  const base = { status: "PAID", stripeSessionId: "cs_test_1", downloadsRevokedAt: null };
  assert.equal(accountRefusal(base, false, env), null);
  assert.equal(accountRefusal({ ...base, status: "PARTIALLY_REFUNDED" }, false, env), null);
  assert.equal(accountRefusal({ ...base, status: "REFUNDED" }, false, env), "forbidden");
  assert.equal(accountRefusal(base, false, liveEnv), "forbidden");
  assert.equal(accountRefusal({ ...base, downloadsRevokedAt: new Date() }, false, env), "revoked");
  assert.equal(accountRefusal(base, true, env), "revoked");
  assert.equal(accountWindowDays, 30);
  // The counter belongs to the purchase and the file, not to a link.
  assert.equal(accountQuotaKey("item1", "a/a.mp4"), "account-download:item1:a/a.mp4");
  assert.equal(orderReference("cmabcdefgh12345678"), "12345678");
});
