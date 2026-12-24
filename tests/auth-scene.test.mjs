import test from "node:test";
import assert from "node:assert/strict";

const previews = async () => (slug, format, card) => ({
  poster: `/${slug}/${format}${card ? "-card" : ""}.jpg`,
  videos: [],
});
const product = { slug: "aurora", name: "Northern Lights", available: true };

test("a live scene brings its name and both pictures", { todo: true }, async () => {
  const { loadAuthScene } = await import("../lib/auth-scene.ts");
  assert.deepEqual(
    await loadAuthScene("aurora", async () => product, previews),
    {
      name: "Northern Lights",
      href: "/product/aurora",
      large: { poster: "/aurora/quadrat.jpg", videos: [] },
      strip: { poster: "/aurora/desktop-card.jpg", videos: [] },
    },
  );
});

test("no scene without a live product or a database", { todo: true }, async () => {
  const { loadAuthScene } = await import("../lib/auth-scene.ts");
  for (const getProduct of [
    async () => undefined,
    async () => ({ ...product, available: false }),
    async () => {
      throw new Error("database down");
    },
  ])
    assert.equal(
      await loadAuthScene("aurora", getProduct, previews),
      undefined,
    );
});
