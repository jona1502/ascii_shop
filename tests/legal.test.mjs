import test from "node:test";
import assert from "node:assert/strict";

const seller = {
  SELLER_NAME: " Example Studio ",
  SELLER_ADDRESS: "1 Example Street | 00000 Example City| |Exampleland",
  SELLER_CONTACT: "seller@example.test",
};

const text = (...paragraphs) => ({
  version: "test-1",
  sections: [{ heading: "Invented heading", paragraphs }],
});

test("seller details need name, address and contact", { todo: true }, async () => {
  const { sellerDetails } = await import("../lib/seller.ts");
  assert.deepEqual(sellerDetails(seller), {
    name: "Example Studio",
    address: ["1 Example Street", "00000 Example City", "Exampleland"],
    contact: ["seller@example.test"],
  });
  assert.equal(sellerDetails({}), undefined);
  for (const name of Object.keys(seller))
    assert.equal(sellerDetails({ ...seller, [name]: " | " }), undefined, name);
});

test("the tax note has no default", { todo: true }, async () => {
  const { sellerTaxNote } = await import("../lib/seller.ts");
  assert.equal(sellerTaxNote({}), undefined);
  assert.equal(sellerTaxNote({ SELLER_TAX_NOTE: "  " }), undefined);
  assert.equal(sellerTaxNote({ SELLER_TAX_NOTE: " Note " }), "Note");
});

test("the health page names what is missing", { todo: true }, async () => {
  const { sellerStatus } = await import("../lib/seller.ts");
  const missing = sellerStatus({ SELLER_NAME: "Example Studio" });
  assert.equal(missing.status, "error");
  assert.match(missing.detail, /SELLER_ADDRESS, SELLER_CONTACT/);
  assert.equal(sellerStatus(seller).status, "ok");
});

test("the shipped legal texts are still missing", { todo: true }, async () => {
  const { legalTexts } = await import("../content/legal.ts");
  assert.deepEqual(legalTexts, { terms: null, withdrawal: null });
});

test("a missing or placeholder text is never published", { todo: true }, async () => {
  const { publishable } = await import("../lib/legal-rules.ts");
  const real = text("An invented sentence.");
  assert.equal(publishable(real), real);
  for (const value of [
    null,
    { version: "", sections: real.sections },
    { version: "test-1", sections: [] },
    text(),
    text("  "),
    text("Placeholder"),
    text("Lorem ipsum dolor."),
    text("Replace with lawyer-approved or generated text."),
  ])
    assert.equal(publishable(value), null, JSON.stringify(value));
});

test("the mail gets the texts only when switched on and complete", { todo: true }, async () => {
  const { mailTexts, mailTextsStatus } = await import("../lib/legal-rules.ts");
  const texts = { terms: text("Terms."), withdrawal: text("Withdrawal.") };
  const on = { ORDER_MAIL_LEGAL_TEXTS: "true" };
  assert.deepEqual(mailTexts({}, texts), []);
  assert.deepEqual(
    mailTexts(on, texts).map(({ title }) => title),
    ["Terms and Conditions", "Right of Withdrawal"],
  );
  assert.deepEqual(mailTexts(on, { ...texts, terms: null }), []);
  assert.deepEqual(mailTexts(on, { ...texts, withdrawal: text("Placeholder") }), []);
  assert.equal(mailTextsStatus({}, texts).status, "none");
  assert.equal(mailTextsStatus(on, texts).status, "ok");
  assert.equal(mailTextsStatus(on, { ...texts, terms: null }).status, "error");
});
