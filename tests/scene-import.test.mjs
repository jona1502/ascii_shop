import test from "node:test";
import assert from "node:assert/strict";

const description = (change = {}) => ({
  version: 1,
  slug: "sakura",
  name: "Sakura",
  description: "Falling petals.",
  category: "nature",
  price: 450,
  files: [
    { name: "sakura-1920x1080.mp4", size: 100 },
    { name: "sakura-still.png", size: 1 },
  ],
  ...change,
});

const load = () => import("../lib/scene-import.ts");

test("A description becomes the scene form and its files in order", async () => {
  const { parseSceneDescription } = await load();
  assert.deepEqual(
    parseSceneDescription(JSON.stringify(description()), "sakura"),
    {
      ok: true,
      scene: {
        slug: "sakura",
        name: "Sakura",
        description: "Falling petals.",
        category: "nature",
        price: 450,
        status: "DRAFT",
        featured: false,
        sortOrder: undefined,
        groupName: null,
        variantLabel: null,
        primary: null,
      },
      files: description().files,
    },
  );
});

test("A description is untrusted: anything off the contract has a reason", async () => {
  const { parseSceneDescription, maxImportFiles } = await load();
  const file = (name, size = 1) => ({ name, size });
  const bad = {
    "not JSON": "{",
    "not an object": "[]",
    null: "null",
    "unknown version": { version: 2 },
    "unknown key": { status: "LIVE" },
    "other slug than the object": { slug: "aurora" },
    "no name": { name: " " },
    "name not text": { name: 5 },
    "no description": { description: undefined },
    "bad category": { category: "No Way" },
    "price as text": { price: "4.50" },
    "price zero": { price: 0 },
    "price negative": { price: -1 },
    "price fraction": { price: 4.5 },
    "price too high": { price: 10_000_000 },
    "no files": { files: [] },
    "files not a list": { files: {} },
    "file not an object": { files: [null] },
    "extra file key": { files: [{ ...file("sakura-a.mp4"), url: "x" }] },
    "path in file name": { files: [file("sakura-/a.mp4")] },
    "dots in file name": { files: [file("sakura-..a.mp4")] },
    "file of another scene": { files: [file("aurora-a.mp4")] },
    "slug without hyphen": { files: [file("sakura.mp4")] },
    "other file type": { files: [file("sakura-a.exe")] },
    "size zero": { files: [file("sakura-a.mp4", 0)] },
    "size as text": { files: [file("sakura-a.mp4", "1")] },
    "size too large": { files: [file("sakura-a.mp4", 2 ** 40)] },
    "duplicate file": {
      files: [file("sakura-a.mp4"), file("sakura-a.mp4")],
    },
    "too many files": {
      files: Array.from({ length: maxImportFiles + 1 }, (_, index) =>
        file(`sakura-${index}.mp4`),
      ),
    },
  };
  for (const [label, change] of Object.entries(bad)) {
    const text =
      typeof change === "string" ? change : JSON.stringify(description(change));
    const result = parseSceneDescription(text, "sakura");
    assert.equal(result.ok, false, label);
    assert.ok(result.reason, label);
  }
});

test("The object key must carry a usable slug", async () => {
  const { parseSceneDescription, importKey, importName } = await load();
  assert.equal(importKey("sakura"), "new-scenes/sakura.json");
  assert.equal(importName("new-scenes/sakura.json"), "sakura");
  for (const key of ["new-scenes/", "new-scenes/a/b.json", "new-scenes/a.txt", "a.json"])
    assert.equal(importName(key), null, key);
  for (const slug of ["new", "Sakura", "a-b"])
    assert.equal(
      parseSceneDescription(JSON.stringify(description({ slug })), slug).ok,
      false,
      slug,
    );
});

test("The import creates a draft unless publish is the boolean true", async () => {
  const { importStatus } = await load();
  assert.equal(importStatus(undefined), "DRAFT");
  assert.equal(importStatus(false), "DRAFT");
  assert.equal(importStatus(true), "LIVE");
  for (const value of [null, "true", "false", "", 1, 0, {}, [true]])
    assert.equal(importStatus(value), null, JSON.stringify(value));
});
