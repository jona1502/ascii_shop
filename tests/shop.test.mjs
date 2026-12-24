import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const directory = new URL("../content/products/", import.meta.url);
const scenes = (await readdir(directory)).filter((f) => f.endsWith(".json") && f !== "order.json");
test("Every scene sells one wallpaper pack for 3 euros", async () => {
  for (const filename of scenes) {
    const product = JSON.parse(
      await readFile(new URL(filename, directory), "utf8"),
    );
    const s = product.slug;
    assert.equal(filename, s + ".json");
    if (["fc_koeln", "arminia"].includes(s))
      assert.deepEqual([product.available, product.draft], [false, true]);
    const suffixes = [
      "-1920x1080.mp4",
      "-2560x1440.mp4",
      "-3440x1440.mp4",
      "-3840x2160.mp4",
      "-1920x1080.png",
      "-2560x1440.png",
      "-3440x1440.png",
      "-3840x2160.png",
      "-art.mp4",
      "-art.png",
    ];
    assert.equal(product.packages.length, 1, s);
    const [pack] = product.packages;
    assert.equal(pack.id, "komplett", s);
    assert.equal(pack.price, 300, s);
    assert.deepEqual(
      [...pack.files].sort(),
      suffixes.map((end) => s + end).sort(),
    );
    assert.deepEqual(
      pack.files,
      suffixes.map((end) => s + end),
      s + " file order",
    );
    for (const portrait of [s + ".mp4", s + ".png"])
      assert.ok(!pack.files.includes(portrait), s + " contains " + portrait);
  }
});

const origin = process.env.SHOP_TEST_URL;
test(
  "Local shop rejects blocked products and invalid webhooks",
  { skip: !origin },
  async () => {
    assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
    async function post(path, data) {
      return fetch(new URL(path, origin), {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(data),
      });
    }
    for (const scene of ["fc_koeln", "arminia", "unknown"]) {
      const response = await post("/api/cart", { scene, package: "komplett" });
      assert.ok(
        response.status >= 400 && response.status < 500,
        scene + " " + response.status,
      );
    }
    const webhook = await post("/api/webhooks/stripe", {
      type: "checkout.session.completed",
    });
    assert.equal(webhook.status, 400);
  },
);

test(
  "Guest cart deduplicates, ignores client prices and requires consent",
  { skip: !origin },
  async () => {
    assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
    const entry = { scene: "aurora", package: "komplett" };
    const post = (path, data, cookie = "") =>
      fetch(new URL(path, origin), {
        method: "POST",
        headers: { origin, cookie, "content-type": "application/json" },
        body: JSON.stringify(data),
      });
    const first = await post("/api/cart", { ...entry, price: 1 });
    assert.equal(first.status, 200);
    const cookie = first.headers.get("set-cookie").split(";")[0];
    const repeat = await post("/api/cart", entry, cookie);
    assert.deepEqual((await repeat.json()).items, [entry]);
    assert.equal(
      (await post("/api/checkout", { consent: false }, cookie)).status,
      400,
    );
  },
);

test("The ultrawide migration covers the seed scenes and koi_pond", async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
  const migrations = (
    await readdir(new URL("../prisma/migrations/", import.meta.url))
  ).sort();
  const name = migrations.find((entry) => entry.endsWith("_pack_ultrawide_stills"));
  // Runs after the launch catalog, which adds sakura with the six file pack.
  assert.ok(name > "20261224090000_launch_catalog", name);
  const sql = await read(`../prisma/migrations/${name}/migration.sql`);
  const seeded = JSON.parse(await read("../content/products/order.json"));
  // Every list of slugs, one per statement.
  const lists = [...sql.matchAll(/p\."slug" IN \(([^)]*)\)/g)].map((match) =>
    [...match[1].matchAll(/'([a-z0-9_]+)'/g)].map((found) => found[1]).sort(),
  );
  assert.equal(lists.length, 2);
  for (const list of lists)
    assert.deepEqual(list, [...seeded, "koi_pond"].sort());
});
