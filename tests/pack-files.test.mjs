import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/pack-files.ts");
const names = (...ends) => ends.map((end) => "aurora" + end);

const current = names(
  "-1920x1080.mp4",
  "-2560x1440.mp4",
  "-3840x2160.mp4",
  "-1920x1080.png",
  "-art.mp4",
  "-art.png",
);

test("Each file shows resolution and format read from its name", async () => {
  const { describeFile } = await load();
  assert.equal(describeFile("aurora-2560x1440.mp4"), "2560x1440 · MP4");
  assert.equal(describeFile("cologne_day-3440x1440.png"), "3440x1440 · PNG");
  assert.equal(describeFile("aurora-art.mp4"), "1080x1080 · MP4");
  assert.equal(describeFile("aurora-art.png"), "1080x1080 · PNG");
  assert.equal(describeFile("bonus.zip"), "ZIP");
  assert.equal(describeFile("README"), "");
  assert.equal(describeFile(""), "");
});

test("The pack is grouped by use, sizes ascending", async () => {
  const { packGroups } = await load();
  const summary = (files) =>
    packGroups(files).map(({ title, sizes }) => [title, ...sizes]);
  assert.deepEqual(summary(current), [
    ["Live wallpaper", "Full HD", "2K", "4K"],
    ["Still wallpaper", "Full HD"],
    ["Square version", "Video", "Still image"],
  ]);
  // Order of the files does not matter; ultrawide and more stills (pull request 24).
  assert.deepEqual(
    summary(
      names(
        "-art.png",
        "-3840x2160.png",
        "-3440x1440.mp4",
        "-1920x1080.mp4",
        "-3840x2160.mp4",
        "-2560x1440.mp4",
        "-3440x1440.png",
        "-1920x1080.png",
        "-2560x1440.png",
        "-art.mp4",
      ),
    ),
    [
      ["Live wallpaper", "Full HD", "2K", "Ultrawide", "4K"],
      ["Still wallpaper", "Full HD", "2K", "Ultrawide", "4K"],
      ["Square version", "Video", "Still image"],
    ],
  );
});

test("Small and unknown packs are grouped without crashing", async () => {
  const { packGroups } = await load();
  assert.deepEqual(packGroups(names("-art.png")), [
    { title: "Square version", detail: "1080x1080", sizes: ["Still image"] },
  ]);
  assert.deepEqual(packGroups(names("-1280x720.png"))[0].sizes, ["1280x720"]);
  assert.deepEqual(
    packGroups(["a-1920x1080.mp4", "intro.mp4", "notes"]).map(
      ({ title, detail }) => [title, detail],
    ),
    [
      ["Live wallpaper", "Seamless video loop, 60 fps, MP4"],
      ["Extras", "2 other files"],
    ],
  );
  assert.equal(packGroups(["bonus.zip"])[0].detail, "1 other file");
  assert.deepEqual(packGroups([]), []);
});

test("A card names the kinds and the largest size", async () => {
  const { packHighlights } = await load();
  assert.equal(packHighlights(current), "Video and still · up to 4K");
  assert.equal(
    packHighlights(names("-1920x1080.png")),
    "Still · up to Full HD",
  );
  assert.equal(packHighlights(names("-art.mp4")), "Video");
  assert.equal(packHighlights(["bonus.zip"]), "");
  assert.equal(packHighlights([]), "");
});
