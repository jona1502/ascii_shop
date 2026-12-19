import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const directory = new URL("../content/products/", import.meta.url);
const scenes = (await readdir(directory)).filter((f) => f.endsWith(".json"));
test("Jede Szene enthält alle Formate in den passenden Paketen", async () => {
  for (const filename of scenes) {
    const product = JSON.parse(
      await readFile(new URL(filename, directory), "utf8"),
    );
    const s = product.slug;
    assert.equal(filename, s + ".json");
    if (["fc_koeln", "arminia"].includes(s))
      assert.equal(product.available, false);
    const desktop = [
      "-1920x1080.mp4",
      "-2560x1440.mp4",
      "-3840x2160.mp4",
      "-1920x1080.png",
    ];
    const handy = [".mp4", ".png"];
    const komplett = [...desktop, ...handy, "-art.mp4", "-art.png"];
    for (const [id, suffixes] of Object.entries({ desktop, handy, komplett })) {
      const matches = product.packages.filter((p) => p.id === id);
      assert.equal(matches.length, 1, s + " / " + id);
      assert.deepEqual(
        matches[0].files.sort(),
        suffixes.map((end) => s + end).sort(),
      );
    }
  }
});

const origin = process.env.SHOP_TEST_URL;
test(
  "Lokaler Shop lehnt gesperrte Produkte und ungültige Webhooks ab",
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
      const response = await post("/api/cart", { scene, package: "desktop" });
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
  "Gastwarenkorb dedupliziert, ignoriert Clientpreise und verlangt Zustimmung",
  { skip: !origin },
  async () => {
    assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname));
    const entry = { scene: "aurora", package: "desktop" };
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
