import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/preview-label.ts");
const todo = { todo: true };

test("a preview is named after its scene, not its slug", todo, async () => {
  const { previewLabel } = await load();
  assert.equal(
    previewLabel("Cologne by Day", "Desktop"),
    "Cologne by Day, desktop preview",
  );
  assert.equal(
    previewLabel("Northern Lights", "Square"),
    "Northern Lights, square preview",
  );
});

test("a preview next to its own name is silent", todo, async () => {
  const { previewLabel } = await load();
  assert.equal(previewLabel(undefined, "Desktop"), "");
});
