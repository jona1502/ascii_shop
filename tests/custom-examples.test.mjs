import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import sharp from "sharp";

const load = () => import("../components/custom-examples-files.ts");
const file = (url) => new URL(`../public${url}`, import.meta.url);

test("Every size of the example picture exists as declared", { todo: true }, async () => {
  const { examples } = await load();
  for (const { sources, width, height } of Object.values(examples)) {
    assert.equal(sources.at(-1).width, width);
    for (const source of sources) {
      const meta = await sharp(readFileSync(file(source.url))).metadata();
      assert.equal(meta.format, "webp", source.url);
      assert.equal(meta.width, source.width, source.url);
      assert.equal(meta.height, (source.width * height) / width, source.url);
    }
  }
});

// A cache may keep a file for long, so a new picture needs a new name.
test("The names of the example picture follow its content", { todo: true }, async () => {
  const { examples } = await load();
  const names = [];
  for (const { sources } of Object.values(examples)) {
    const largest = readFileSync(file(sources.at(-1).url));
    const hash = createHash("sha256").update(largest).digest("hex").slice(0, 8);
    for (const { url, width } of sources) {
      assert.ok(url.endsWith(`-${hash}-${width}.webp`), url);
      names.push(url.replace("/custom/", ""));
    }
  }
  assert.deepEqual(readdirSync(file("/custom/")).sort(), names.sort());
});
