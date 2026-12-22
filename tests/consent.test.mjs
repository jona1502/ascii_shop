import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/consent.ts");
const todo = { todo: true };

// Stripe limits a metadata value to 500 characters.
test("the wording fits into the metadata of a checkout", todo, async () => {
  const { consentText } = await load();
  assert.ok(consentText.length > 0 && consentText.length <= 500);
});

test("checkout needs consent to the current wording", todo, async () => {
  const { consentText, consentProblem } = await load();
  assert.equal(consentProblem({ consent: true, consentText }), null);
  for (const body of [null, "x", {}, { consent: false, consentText }])
    assert.match(consentProblem(body), /confirm/);
  // A cart page from before a change of the wording.
  for (const body of [{ consent: true }, { consent: true, consentText: "Old." }])
    assert.match(consentProblem(body), /Reload/);
});
