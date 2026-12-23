import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/tax-mode.ts");
const todo = { todo: true };

test("SHOP_TAX_MODE defaults to stripe and knows none", todo, async () => {
  const { taxMode } = await load();
  assert.equal(taxMode({}), "stripe");
  assert.equal(taxMode({ SHOP_TAX_MODE: " " }), "stripe");
  assert.equal(taxMode({ SHOP_TAX_MODE: "stripe" }), "stripe");
  assert.equal(taxMode({ SHOP_TAX_MODE: " none " }), "none");
  assert.equal(taxMode({ SHOP_TAX_MODE: "off" }), undefined);
});

test("only stripe mode sends tax parameters to checkout", todo, async () => {
  const { checkoutTax } = await load();
  assert.deepEqual(checkoutTax("stripe"), {
    automaticTax: { enabled: true },
    priceTax: { tax_behavior: "inclusive" },
  });
  assert.deepEqual(checkoutTax("none"), {
    automaticTax: { enabled: false },
    priceTax: {},
  });
});

test("the price note claims VAT only when it is charged", todo, async () => {
  const { priceNote } = await load();
  const note = { SELLER_TAX_NOTE: " Invented tax note. " };
  assert.equal(priceNote(note), "incl. VAT");
  assert.equal(priceNote({ ...note, SHOP_TAX_MODE: "wrong" }), "incl. VAT");
  assert.equal(
    priceNote({ ...note, SHOP_TAX_MODE: "none" }),
    "Invented tax note.",
  );
  assert.equal(priceNote({ SHOP_TAX_MODE: "none" }), undefined);
});

test("the health page shows the mode and its problems", todo, async () => {
  const { taxStatus } = await load();
  assert.equal(taxStatus({}).status, "ok");
  assert.match(taxStatus({}).detail, /^stripe\b/);

  const none = { SHOP_TAX_MODE: "none", SELLER_TAX_NOTE: "Invented." };
  assert.equal(taxStatus(none).status, "ok");
  assert.match(taxStatus(none).detail, /^none\b/);

  const silent = taxStatus({ SHOP_TAX_MODE: "none" });
  assert.equal(silent.status, "error");
  assert.match(silent.detail, /SELLER_TAX_NOTE/);

  const unknown = taxStatus({ SHOP_TAX_MODE: "sk_secret" });
  assert.equal(unknown.status, "error");
  assert.match(unknown.detail, /SHOP_TAX_MODE/);
  assert.doesNotMatch(unknown.detail, /sk_secret/);
});
