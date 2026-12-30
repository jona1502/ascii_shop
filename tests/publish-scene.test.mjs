import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { importKey, parseSceneDescription } from "../lib/scene-import.ts";

const require = createRequire(import.meta.url);
const load = () => require("../scripts/publish-rules");

const scene = { name: "Sakura", description: "A cherry tree.", category: "nature", price: 3 };
const names = [
  "sakura-1920x1080.mp4", "sakura-2560x1440.mp4", "sakura-3440x1440.mp4", "sakura-3840x2160.mp4",
  "sakura-1920x1080.png", "sakura-2560x1440.png", "sakura-3440x1440.png", "sakura-3840x2160.png",
  "sakura-art.mp4", "sakura-art.png",
];

async function tree(t, paths) {
  const root = await mkdtemp(join(tmpdir(), "publish-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const path of paths) {
    await mkdir(join(root, path, ".."), { recursive: true });
    await writeFile(join(root, path), "x");
  }
  return root;
}

// What ffprobe says about a good render.
function goodProbe(file) {
  if (file.kind === "image") return { codec: "png", width: file.width, height: file.height };
  return { codec: "h264", width: file.width, height: file.height, rate: "60/1",
    averageRate: "60/1", pixelFormat: "yuv420p", duration: 12 };
}

test("the pack is the ten files every scene sells", () => {
  const { packFiles } = load();
  const files = packFiles("sakura");
  assert.deepEqual(files.map((file) => file.name), names);
  const seeded = require("../content/products/sakura.json").packages[0].files;
  assert.deepEqual(names, seeded);
  assert.deepEqual(files[2].args, ["--wide", "--ultra", "--res", "1440"]);
  assert.deepEqual(files[6].args, ["--wide", "--ultra", "--res", "1440", "--preview", "4"]);
  assert.deepEqual(files[7].args, ["--wide", "--res", "2160", "--preview", "4"]);
  assert.deepEqual(files[9].args, ["--art-only", "--preview", "4"]);
  assert.deepEqual(files.map((file) => `${file.width}x${file.height}`), [
    "1920x1080", "2560x1440", "3440x1440", "3840x2160",
    "1920x1080", "2560x1440", "3440x1440", "3840x2160",
    "1080x1080", "1080x1080",
  ]);
});

test("a scene is found directly or in a group, never in a dot folder", async (t) => {
  const { findScene } = load();
  const root = await tree(t, ["nyc/nyc.py", "nature/sakura/sakura.py",
    ".claude/old/sakura/sakura.py", "empty/readme"]);
  assert.equal(await findScene(root, "nyc"), join(root, "nyc"));
  assert.equal(await findScene(root, "sakura"), join(root, "nature", "sakura"));
  await assert.rejects(findScene(root, "snow"), /not found/);
});

test("an ambiguous scene needs its group", async (t) => {
  const { findScene, parseSceneArgument } = load();
  const root = await tree(t, ["aurora/aurora.py", "nature/aurora/aurora.py"]);
  await assert.rejects(findScene(root, "aurora"), /Ambiguous[\s\S]*nature\/aurora/);
  assert.deepEqual(parseSceneArgument("nature/aurora"), { group: "nature", slug: "aurora" });
  assert.equal(await findScene(root, "aurora", "nature"), join(root, "nature", "aurora"));
});

test("a slug the shop cannot use is refused", () => {
  const { parseSceneArgument } = load();
  for (const bad of ["new", "Sakura", "fc-koeln", "../x", ".hidden/x", "a/b/c"]) {
    assert.throws(() => parseSceneArgument(bad), undefined, bad);
  }
});

test("scene.json gives integer cents", () => {
  const { parseSceneJson } = load();
  for (const [price, cents] of [[3, 300], [0.07, 7], [19.99, 1999]]) {
    assert.equal(parseSceneJson(JSON.stringify({ ...scene, price })).price, cents);
  }
});

test("every problem of scene.json is named", () => {
  const { parseSceneJson } = load();
  assert.throws(() => parseSceneJson("{"), /not valid JSON/);
  assert.throws(() => parseSceneJson("[]"), /object/);
  assert.throws(
    () => parseSceneJson(JSON.stringify({ name: " ", category: "No Way", price: "3" })),
    /name[\s\S]*description[\s\S]*category[\s\S]*price/,
  );
  for (const price of [0, -1, 1.005]) {
    assert.throws(() => parseSceneJson(JSON.stringify({ ...scene, price })), /price/);
  }
});

test("the description is what the admin reads", () => {
  const { buildDescription } = load();
  const files = [{ name: names[0], size: 5 }, { name: names[1], size: 7 }];
  assert.deepEqual(buildDescription("sakura", { ...scene, price: 300 }, files), {
    version: 1, slug: "sakura", name: "Sakura", description: "A cherry tree.",
    category: "nature", price: 300, files,
  });
});

test("wrong renders are reported", () => {
  const { packFiles, checkPack } = load();
  const files = packFiles("sakura");
  const results = files.map(goodProbe);
  assert.deepEqual(checkPack(files, results), []);
  results[0] = { ...results[0], width: 1280, codec: "hevc", pixelFormat: "yuv444p" };
  results[1] = { ...results[1], rate: "30/1" };
  results[2] = { ...results[2], duration: 11.5 };
  results[4] = { ...results[4], height: 1 };
  results[8] = { ...results[8], duration: 6 };
  const errors = checkPack(files, results).join("\n");
  for (const pattern of [/1920x1080\.mp4.*1280x1080/, /hevc/, /yuv444p/, /30\/1/,
    /11\.5/, /1920x1080\.png/, /art\.mp4/]) {
    assert.match(errors, pattern);
  }
});

// A storage that records what was written, and can fail for one key.
function fakeClient(failing) {
  const writes = [];
  return {
    writes,
    async send(command) {
      const { Bucket, Key, Body, ContentType } = command.input;
      if (command.constructor.name === "GetObjectCommand") {
        throw Object.assign(new Error("none"), { name: "NoSuchKey" });
      }
      if (Key === failing) throw new Error("upload failed");
      const chunks = [];
      for await (const chunk of Body) chunks.push(chunk);
      writes.push({ bucket: Bucket, key: Key, type: ContentType, body: Buffer.concat(chunks).toString() });
    },
  };
}

async function publish(t, { failing, probe = goodProbe } = {}) {
  const { packFiles, publishScene } = load();
  const root = await tree(t, names.map((name) => `pack/${name}`));
  const client = fakeClient(failing);
  const run = publishScene({
    client,
    buckets: { publicBucket: "pub", privateBucket: "priv" },
    slug: "sakura",
    scene: { ...scene, price: 300 },
    files: packFiles("sakura").map((file) => ({ ...file, path: join(root, "pack", file.name) })),
    probe,
    tempDir: root,
    render: async (previews, directory) => {
      await writeFile(join(directory, "desktop.mp4"), "preview");
      return { files: ["desktop.mp4"], entry: {} };
    },
  });
  return { client, run, root };
}

test("the description is uploaded last, to the private bucket", async (t) => {
  const { client, run } = await publish(t);
  await run;
  assert.deepEqual(client.writes.map(({ bucket, key }) => `${bucket}/${key}`), [
    "pub/sakura/desktop.mp4", "pub/manifest.json",
    ...names.map((name) => `priv/sakura/${name}`),
    "priv/new-scenes/sakura.json",
  ]);
  const last = client.writes.at(-1);
  assert.equal(last.type, "application/json");
  assert.deepEqual(JSON.parse(last.body).files, names.map((name) => ({ name, size: 1 })));
});

test("after a failed check nothing is uploaded", async (t) => {
  const { client, run } = await publish(t, {
    probe: (file) => ({ ...goodProbe(file), width: 1 }),
  });
  await assert.rejects(run, /Checks failed/);
  assert.deepEqual(client.writes, []);
});

test("a failed upload leaves the description unwritten", async (t) => {
  const { client, run } = await publish(t, { failing: "sakura/sakura-art.png" });
  await assert.rejects(run, /upload failed/);
  assert.ok(client.writes.length);
  assert.ok(!client.writes.some(({ key }) => key.startsWith("new-scenes/")));
});

test("the art repo comes from --source, the environment or next to the shop", async (t) => {
  const { findArtRoot } = load();
  const root = await tree(t, ["shop/x", "ascii_art/x", "other/x"]);
  const shop = join(root, "shop");
  assert.equal(await findArtRoot({ shop, env: {} }), join(root, "ascii_art"));
  await mkdir(join(root, "ascii"));
  assert.equal(await findArtRoot({ shop, env: {} }), join(root, "ascii"));
  const env = { ASCII_ART_DIR: join(root, "other") };
  assert.equal(await findArtRoot({ shop, env }), join(root, "other"));
  assert.equal(await findArtRoot({ shop, env, source: join(root, "ascii_art") }), join(root, "ascii_art"));
  await assert.rejects(findArtRoot({ shop, env: {}, source: join(root, "nope") }), /nope/);
});

test("a preview mapping is shared with sync-assets", () => {
  const { previewSources } = require("../scripts/scene-upload");
  assert.deepEqual(previewSources("sakura"), {
    desktop: "sakura-1920x1080.mp4", quadrat: "sakura-art.mp4",
  });
});

test("the admin accepts the description the command uploads", async (t) => {
  const { parseSceneJson, buildDescription, descriptionKey, packFiles, fileSizes } = load();
  const root = await tree(t, names);
  const files = packFiles("sakura").map((file) => ({ ...file, path: join(root, file.name) }));
  const description = buildDescription(
    "sakura", parseSceneJson(JSON.stringify(scene)), await fileSizes(files),
  );
  const parsed = parseSceneDescription(JSON.stringify(description), "sakura");
  assert.ok(parsed.ok, parsed.reason);
  assert.equal(parsed.scene.price, 300);
  assert.equal(parsed.scene.status, "DRAFT");
  assert.deepEqual(parsed.files, names.map((name) => ({ name, size: 1 })));
  assert.equal(descriptionKey("sakura"), importKey("sakura"));
});

const customId = "cmabc0123456789abcdefghij";
const customSlug = `custom_${customId}`;

test("only the id of a custom order names a private upload", { todo: true }, () => {
  const { privateSlug } = load();
  assert.equal(privateSlug(customId), customSlug);
  for (const value of ["", "c1", customSlug, `${customId}/x`, "../etc", customId.toUpperCase()])
    assert.throws(() => privateSlug(value), /custom order id/, value);
});

test("a private upload never touches the public bucket", { todo: true }, async (t) => {
  const { packFiles, publishPrivate } = load();
  const files = packFiles(customSlug);
  const root = await tree(t, files.map((file) => file.name));
  const client = fakeClient();
  await publishPrivate({
    client,
    buckets: { publicBucket: "pub", privateBucket: "priv" },
    slug: customSlug,
    files: files.map((file) => ({ ...file, path: join(root, file.name) })),
    probe: goodProbe,
  });
  assert.deepEqual(
    client.writes.map(({ bucket, key }) => `${bucket}/${key}`),
    files.map((file) => `priv/${customSlug}/${file.name}`),
  );
});

test("a private upload is checked like any other", { todo: true }, async (t) => {
  const { packFiles, publishPrivate } = load();
  const files = packFiles(customSlug);
  const client = fakeClient();
  await assert.rejects(
    publishPrivate({
      client,
      buckets: { publicBucket: "pub", privateBucket: "priv" },
      slug: customSlug,
      files,
      probe: (file) => ({ ...goodProbe(file), width: 1 }),
    }),
    /Checks failed/,
  );
  assert.deepEqual(client.writes, []);
});
