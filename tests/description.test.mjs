import test from "node:test";
import assert from "node:assert/strict";

const todo = { todo: true };

test("Blank lines split a description into paragraphs", todo, async () => {
  const { descriptionParagraphs } = await import("../lib/description.ts");
  assert.deepEqual(descriptionParagraphs("One short sentence."), [
    "One short sentence.",
  ]);
  assert.deepEqual(
    descriptionParagraphs("First.\r\nStill first.\r\n\r\nSecond.\n  \n\n Third. \n"),
    ["First.\nStill first.", "Second.", "Third."],
  );
  assert.deepEqual(descriptionParagraphs(""), []);
  assert.deepEqual(descriptionParagraphs(" \n\n "), []);
});

test("A summary keeps a short text and only flattens its lines", todo, async () => {
  const { summaryText } = await import("../lib/description.ts");
  assert.equal(summaryText("A calm sea.\n\nSlow waves.", 160), "A calm sea. Slow waves.");
  assert.equal(summaryText("", 160), "");
});

test("A summary ends with a whole sentence where one fits", todo, async () => {
  const { summaryText } = await import("../lib/description.ts");
  const text = "Green ribbons drift over a dark ridge. The stars stay still while the light moves.";
  assert.equal(summaryText(text, 50), "Green ribbons drift over a dark ridge.");
});

test("A summary without a usable sentence end cuts at a word", todo, async () => {
  const { summaryText } = await import("../lib/description.ts");
  assert.equal(summaryText("alpha bravo, charlie delta echo", 16), "alpha bravo…");
  // A single long word is cut, never a character in halves.
  assert.equal(summaryText("x".repeat(30), 10), "x".repeat(9) + "…");
  assert.equal(summaryText("abcdefgh😀tail", 10), "abcdefgh…");
});
