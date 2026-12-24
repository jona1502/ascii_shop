import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/promo-cache.ts");
const todo = { todo: true };
const tick = () => new Promise((resolve) => setImmediate(resolve));

function setup(createPromoCache, answers) {
  const clock = { now: 1_000_000 };
  const calls = [];
  const cache = createPromoCache({
    load: async (id) => {
      calls.push(id);
      const answer = answers.shift();
      if (answer instanceof Error) throw answer;
      return answer;
    },
    now: () => clock.now,
    waitMs: 20,
  });
  return { cache, clock, calls };
}
const good = { usable: true, expiresAt: null };
const bad = { usable: false, expiresAt: null };

test("the state is asked once a minute", todo, async () => {
  const { createPromoCache } = await load();
  const { cache, clock, calls } = setup(createPromoCache, [good, bad]);
  assert.equal(await cache.usable("promo_1"), true);
  clock.now += 59_000;
  assert.equal(await cache.usable("promo_1"), true);
  assert.equal(calls.length, 1);
  // Older than a minute: answered at once, refreshed for the next page.
  clock.now += 2_000;
  assert.equal(await cache.usable("promo_1"), true);
  await tick();
  assert.equal(await cache.usable("promo_1"), false);
  assert.equal(calls.length, 2);
});

test("a very old answer is not shown", todo, async () => {
  const { createPromoCache } = await load();
  const { cache, clock } = setup(createPromoCache, [good, bad]);
  await cache.usable("promo_1");
  clock.now += 10 * 60_000;
  assert.equal(await cache.usable("promo_1"), false);
});

test("a failure hides the banner and is not repeated at once", todo, async () => {
  const { createPromoCache } = await load();
  const { cache, calls } = setup(createPromoCache, [new Error("down")]);
  assert.equal(await cache.usable("promo_1"), false);
  assert.equal(await cache.usable("promo_1"), false);
  assert.equal(calls.length, 1);
});

test("a slow Stripe does not hold up the page", todo, async () => {
  const { createPromoCache } = await load();
  let release;
  const cache = createPromoCache({
    load: () => new Promise((resolve) => (release = resolve)),
    waitMs: 20,
  });
  assert.equal(await cache.usable("promo_1"), false);
  release(good);
  await tick();
  assert.equal(await cache.usable("promo_1"), true);
});

test("an admin change is read at once", todo, async () => {
  const { createPromoCache } = await load();
  const { cache, calls } = setup(createPromoCache, [good, bad, good]);
  await cache.usable("promo_1");
  cache.invalidate();
  assert.equal(await cache.usable("promo_1"), false);
  // Another code is another question.
  assert.equal(await cache.usable("promo_2"), true);
  assert.deepEqual(calls, ["promo_1", "promo_1", "promo_2"]);
});

test("a known expiry ends the banner within the minute", todo, async () => {
  const { createPromoCache } = await load();
  const { cache, clock } = setup(createPromoCache, [
    { usable: true, expiresAt: 1_000_000 + 5_000 },
  ]);
  assert.equal(await cache.usable("promo_1"), true);
  clock.now += 6_000;
  assert.equal(await cache.usable("promo_1"), false);
});

test("an answer from before an admin change is dropped", todo, async () => {
  const { createPromoCache } = await load();
  const releases = [];
  const cache = createPromoCache({
    load: () => new Promise((resolve) => releases.push(resolve)),
    waitMs: 20,
  });
  await cache.usable("promo_1");
  cache.invalidate();
  releases[0](good);
  await tick();
  const second = cache.usable("promo_1");
  releases[1](bad);
  assert.equal(await second, false);
});
