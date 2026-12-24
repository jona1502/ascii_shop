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

test("seller details need name, address and contact", async () => {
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

test("the tax note has no default", async () => {
  const { sellerTaxNote } = await import("../lib/seller.ts");
  assert.equal(sellerTaxNote({}), undefined);
  assert.equal(sellerTaxNote({ SELLER_TAX_NOTE: "  " }), undefined);
  assert.equal(sellerTaxNote({ SELLER_TAX_NOTE: " Note " }), "Note");
});

test("the health page names what is missing", async () => {
  const { sellerStatus } = await import("../lib/seller.ts");
  const missing = sellerStatus({ SELLER_NAME: "Example Studio" });
  assert.equal(missing.status, "error");
  assert.match(missing.detail, /SELLER_ADDRESS, SELLER_CONTACT/);
  assert.equal(sellerStatus(seller).status, "ok");
});

test("the shipped legal texts appear only with complete seller details", async () => {
  const { legalTexts } = await import("../content/legal.ts");
  const { legalText } = await import("../lib/legal-rules.ts");
  for (const [name, shipped] of Object.entries(legalTexts)) {
    assert.equal(legalText(shipped, {}, true), null, name);
    assert.equal(
      legalText(shipped, { ...seller, SELLER_ADDRESS: "" }, true),
      null,
      name,
    );
    const shown = JSON.stringify(legalText(shipped, seller, true));
    assert.ok(
      shown.includes(
        "Example Studio, 1 Example Street, 00000 Example City, Exampleland, seller@example.test",
      ),
      name,
    );
    assert.doesNotMatch(shown, /[{]\w+[}]/, name);
  }
});

test("the withdrawal function is named only while it is switched on", async () => {
  const { legalTexts } = await import("../content/legal.ts");
  const { legalText } = await import("../lib/legal-rules.ts");
  const shown = (on) =>
    JSON.stringify(legalText(legalTexts.withdrawal, seller, on));
  assert.match(shown(true), /“Withdraw from contract”/);
  assert.doesNotMatch(shown(false), /Withdraw from contract|withdrawalFunction/);
});

test("special characters in the seller details are kept", async () => {
  const { legalText } = await import("../lib/legal-rules.ts");
  const env = { ...seller, SELLER_NAME: "A $& B" };
  assert.match(
    legalText(text("To {seller}."), env, false).sections[0].paragraphs[0],
    /^To A \$& B, 1 Example Street/,
  );
});

test("a missing or placeholder text is never published", async () => {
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

test("the mail gets the texts only when switched on and complete", async () => {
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
