import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/menu-keys.ts");

test("arrows move through a menu and wrap around", async () => {
  const { nextMenuIndex } = await load();
  assert.equal(nextMenuIndex("ArrowDown", 0, 3), 1);
  assert.equal(nextMenuIndex("ArrowDown", 2, 3), 0);
  assert.equal(nextMenuIndex("ArrowUp", 0, 3), 2);
});

test("from the button, arrows enter at the near end", async () => {
  const { nextMenuIndex } = await load();
  assert.equal(nextMenuIndex("ArrowDown", -1, 3), 0);
  assert.equal(nextMenuIndex("ArrowUp", -1, 3), 2);
});

test("Home and End jump, other keys are left alone", async () => {
  const { nextMenuIndex } = await load();
  assert.equal(nextMenuIndex("Home", 2, 3), 0);
  assert.equal(nextMenuIndex("End", 0, 3), 2);
  assert.equal(nextMenuIndex("Tab", 0, 3), null);
  assert.equal(nextMenuIndex("ArrowDown", -1, 0), null);
});
