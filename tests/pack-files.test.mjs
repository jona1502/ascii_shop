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

test("Each file shows resolution and format read from its name", { todo: true }, async () => {
  const { describeFile } = await load();
  assert.equal(describeFile("aurora-2560x1440.mp4"), "2560x1440 · MP4");
  assert.equal(describeFile("cologne_day-3440x1440.png"), "3440x1440 · PNG");
  assert.equal(describeFile("aurora-art.mp4"), "1080x1080 · MP4");
  assert.equal(describeFile("aurora-art.png"), "1080x1080 · PNG");
  assert.equal(describeFile("bonus.zip"), "ZIP");
  assert.equal(describeFile("README"), "");
  assert.equal(describeFile(""), "");
});

test("The pack description follows the files", { todo: true }, async () => {
  const { packSummary } = await load();
  assert.equal(
    packSummary(current),
    "Desktop video in FHD, 2K and 4K · Square video · Still images in FHD and square",
  );
  // Order of the files does not matter; ultrawide and more stills (pull request 24).
  assert.equal(
    packSummary(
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
    "Desktop video in FHD, 2K, ultrawide and 4K · Square video · Still images in FHD, 2K, ultrawide, 4K and square",
  );
});

test("Small and unknown packs are described without crashing", { todo: true }, async () => {
  const { packSummary } = await load();
  assert.equal(packSummary(names("-art.png")), "Square still image");
  assert.equal(packSummary(names("-1280x720.png")), "Still image in 1280x720");
  assert.equal(
    packSummary(["a-1920x1080.mp4", "intro.mp4", "notes"]),
    "Desktop video in FHD · 2 other files",
  );
  assert.equal(packSummary(["bonus.zip"]), "1 other file");
  assert.equal(packSummary([]), "");
});

test("Frame rate and loop length are named only for packs with a video", { todo: true }, async () => {
  const { videoNote } = await load();
  assert.equal(videoNote(current), "Videos: H.264, 60 fps, 12 second seamless loop");
  assert.equal(videoNote(names("-art.png")), undefined);
});
