import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/preview-play.ts");
const todo = { todo: true };

/** Keys are positions in the page: the smaller one comes first. */
async function slot() {
  const { createVideoSlot } = await load();
  return createVideoSlot((a, b) => a < b);
}

test("data saver and slow connections get images only", todo, async () => {
  const { savesData } = await load();
  assert.equal(savesData({ saveData: true, effectiveType: "4g" }), true);
  for (const effectiveType of ["slow-2g", "2g", "3g"])
    assert.equal(savesData({ effectiveType }), true, effectiveType);
  assert.equal(savesData({ saveData: false, effectiveType: "4g" }), false);
  // Safari and Firefox do not tell: videos stay as they are.
  assert.equal(savesData(undefined), false);
});

test("a preview must be half visible to play", todo, async () => {
  const videos = await slot();
  videos.offer(1, 0.3);
  assert.equal(videos.current(), undefined);
  videos.offer(1, 0.5);
  assert.equal(videos.current(), 1);
});

test("only the most visible preview plays", todo, async () => {
  const videos = await slot();
  videos.offer(2, 1);
  videos.offer(1, 0.8);
  assert.equal(videos.current(), 2);
});

test("of equally visible previews the first one plays", todo, async () => {
  const videos = await slot();
  videos.offer(3, 1);
  videos.offer(2, 0.99);
  assert.equal(videos.current(), 2);
});

test("the next preview takes over when one leaves", todo, async () => {
  const videos = await slot();
  let changes = 0;
  const leave = videos.subscribe(() => changes++);
  videos.offer(1, 1);
  videos.offer(2, 1);
  assert.equal(changes, 1);
  videos.withdraw(1);
  assert.equal(videos.current(), 2);
  assert.equal(changes, 2);
  leave();
  videos.withdraw(2);
  assert.equal(videos.current(), undefined);
  assert.equal(changes, 2);
});
