import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/preview-files.ts");
const todo = { todo: true };

const files = {
  jpg: "desktop.0123456789.jpg",
  mp4: "desktop.1123456789.mp4",
  av1: "desktop-av1.2123456789.mp4",
  card: {
    mp4: "desktop-card.3123456789.mp4",
    av1: "desktop-card-av1.4123456789.mp4",
  },
  posters: [
    { file: "desktop-960.6123456789.avif", width: 960 },
    { file: "desktop-480.5123456789.avif", width: 480 },
  ],
};
const manifest = { version: 1, scenes: { aurora: { desktop: files } } };
const root = "https://previews.example.test";

test("without a manifest only today's files are asked for", todo, async () => {
  const { previewMedia, parseManifest } = await load();
  assert.deepEqual(
    previewMedia(parseManifest(undefined), root, "aurora", "desktop", true),
    {
      poster: `${root}/aurora/desktop.jpg`,
      videos: [{ src: `${root}/aurora/desktop.mp4` }],
    },
  );
});

test("a listed scene gets AV1 first and MP4 as fallback", todo, async () => {
  const { previewMedia, parseManifest } = await load();
  const media = previewMedia(
    parseManifest(manifest), root, "aurora", "desktop",
  );
  assert.equal(media.poster, `${root}/aurora/${files.jpg}`);
  assert.deepEqual(media.videos, [
    { src: `${root}/aurora/${files.av1}`, type: 'video/mp4; codecs="av01.0.08M.08"' },
    { src: `${root}/aurora/${files.mp4}`, type: "video/mp4" },
  ]);
  assert.equal(
    media.posterSet,
    `${root}/aurora/desktop-480.5123456789.avif 480w, ${root}/aurora/desktop-960.6123456789.avif 960w`,
  );
  // If a listed file is missing after all, today's files are left.
  assert.equal(media.plain.poster, `${root}/aurora/desktop.jpg`);
});

test("cards get the small video", todo, async () => {
  const { previewMedia, parseManifest } = await load();
  const media = previewMedia(
    parseManifest(manifest), root, "aurora", "desktop", true,
  );
  assert.deepEqual(
    media.videos.map(({ src }) => src),
    [`${root}/aurora/${files.card.av1}`, `${root}/aurora/${files.card.mp4}`],
  );
});

test("a scene or format that is not listed stays as it is", todo, async () => {
  const { previewMedia, parseManifest } = await load();
  const parsed = parseManifest(manifest);
  for (const [slug, format] of [["waves", "desktop"], ["aurora", "quadrat"], ["constructor", "desktop"]])
    assert.deepEqual(previewMedia(parsed, root, slug, format).videos, [
      { src: `${root}/${slug}/${format}.mp4` },
    ]);
});

test("a broken manifest entry is ignored", todo, async () => {
  const { parseManifest } = await load();
  for (const bad of [
    null, "x", { version: 2, scenes: manifest.scenes },
    { version: 1, scenes: { aurora: { desktop: { ...files, mp4: "../secret.mp4" } } } },
    { version: 1, scenes: { aurora: { desktop: { ...files, jpg: undefined } } } },
  ])
    assert.equal(parseManifest(bad).scenes.aurora?.desktop, undefined);
  // A broken optional file does not take the rest with it.
  const parsed = parseManifest({
    version: 1,
    scenes: { aurora: { desktop: { ...files, av1: "a b", posters: [{ file: "x.avif", width: "480" }] } } },
  });
  assert.equal(parsed.scenes.aurora.desktop.av1, undefined);
  assert.equal(parsed.scenes.aurora.desktop.posters, undefined);
});

test("a new render keeps the entries of the other scenes", todo, async () => {
  const { mergeManifest, parseManifest } = await load();
  const merged = mergeManifest(parseManifest(manifest), "waves", { quadrat: files });
  assert.deepEqual(Object.keys(merged.scenes), ["aurora", "waves"]);
  const again = mergeManifest(merged, "aurora", { quadrat: files });
  assert.deepEqual(Object.keys(again.scenes.aurora), ["desktop", "quadrat"]);
});

test("a file name carries the checksum of the content", todo, async () => {
  const { hashedName } = await load();
  assert.equal(hashedName("desktop.mp4", "0123456789abcdef"), "desktop.0123456789.mp4");
});

test("the manifest is read once and again after a while", todo, async () => {
  const { createManifestCache } = await load();
  let time = 0, reads = 0, answer = async () => manifest;
  const read = createManifestCache(() => (reads++, answer()), { ttl: 100, now: () => time });
  const [first] = await Promise.all([read(), read()]);
  assert.equal(reads, 1);
  assert.ok(first.scenes.aurora);
  await read();
  assert.equal(reads, 1);
  // Unreachable: the last list stays.
  answer = async () => { throw new Error("offline"); };
  time = 100;
  assert.ok((await read()).scenes.aurora);
  await new Promise(setImmediate);
  assert.ok((await read()).scenes.aurora);
  assert.equal(reads, 2);
  // Gone: back to today's files. A visitor does not wait for the answer.
  answer = async () => undefined;
  time = 200;
  assert.ok((await read()).scenes.aurora);
  await new Promise(setImmediate);
  assert.deepEqual((await read()).scenes, {});
});
