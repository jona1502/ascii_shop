import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/motion-preference.ts");
const todo = { todo: true };

function memory() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test("animations run until the visitor pauses them", todo, async () => {
  const { createMotionPreference } = await load();
  const store = memory();
  assert.equal(createMotionPreference(() => store).paused(), false);
});

test("the choice is kept for the next page", todo, async () => {
  const { createMotionPreference } = await load();
  const store = memory();
  createMotionPreference(() => store).set(true);
  const next = createMotionPreference(() => store);
  assert.equal(next.paused(), true);
  next.set(false);
  assert.equal(createMotionPreference(() => store).paused(), false);
});

test("subscribers hear about a change until they leave", todo, async () => {
  const { createMotionPreference } = await load();
  const store = memory();
  const preference = createMotionPreference(() => store);
  let calls = 0;
  const leave = preference.subscribe(() => calls++);
  preference.set(true);
  leave();
  preference.set(false);
  assert.equal(calls, 1);
});

test("pausing works without usable storage", todo, async () => {
  const { createMotionPreference } = await load();
  const preference = createMotionPreference(() => {
    throw new Error("blocked");
  });
  assert.equal(preference.paused(), false);
  preference.set(true);
  assert.equal(preference.paused(), true);
});
