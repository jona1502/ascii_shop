import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/variants.ts");
const todo = { todo: true };

test("day and night variants are a time of day", todo, async () => {
  const { variantGroupLabel } = await load();
  assert.equal(variantGroupLabel(["Night", "Day"]), "Time of day");
  assert.equal(variantGroupLabel(["dawn", "Dusk"]), "Time of day");
});

test("other variants get a neutral name", todo, async () => {
  const { variantGroupLabel } = await load();
  assert.equal(variantGroupLabel(["Summer", "Winter"]), "Variant");
  assert.equal(variantGroupLabel(["Day", "Rain"]), "Variant");
  assert.equal(variantGroupLabel([]), "Variant");
});
