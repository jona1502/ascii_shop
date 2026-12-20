import test from "node:test";
import assert from "node:assert/strict";

const base = {
  amount_total: 300,
  currency: "eur",
  payment_intent: "pi_123",
  customer_details: { address: { country: "DE" } },
  total_details: { amount_tax: 48 },
};

test("maps payment intent, country, tax, net amount and currency", { todo: true }, async () => {
  const { orderFieldsFromSession } = await import("../lib/stripe-order.ts");
  assert.deepEqual(orderFieldsFromSession(base), {
    paymentIntentId: "pi_123",
    country: "DE",
    tax: 48,
    subtotal: 252,
    currency: "eur",
  });
});

test("accepts an expanded payment intent object", { todo: true }, async () => {
  const { orderFieldsFromSession } = await import("../lib/stripe-order.ts");
  assert.equal(
    orderFieldsFromSession({ ...base, payment_intent: { id: "pi_obj" } }).paymentIntentId,
    "pi_obj",
  );
});

test("normalizes the country and drops invalid values", { todo: true }, async () => {
  const { orderFieldsFromSession } = await import("../lib/stripe-order.ts");
  const country = (value) =>
    orderFieldsFromSession({ ...base, customer_details: { address: { country: value } } })
      .country;
  assert.equal(country("de"), "DE");
  assert.equal(country("DEU"), null);
  assert.equal(country(""), null);
  assert.equal(country(null), null);
});

test("missing values become null instead of throwing", { todo: true }, async () => {
  const { orderFieldsFromSession } = await import("../lib/stripe-order.ts");
  assert.deepEqual(
    orderFieldsFromSession({ amount_total: 300, currency: "eur" }),
    { paymentIntentId: null, country: null, tax: null, subtotal: null, currency: "eur" },
  );
  assert.deepEqual(
    orderFieldsFromSession({
      amount_total: null,
      currency: null,
      payment_intent: null,
      customer_details: null,
      total_details: null,
    }),
    { paymentIntentId: null, country: null, tax: null, subtotal: null, currency: "eur" },
  );
});

test("zero tax is kept and gives subtotal equal to total", { todo: true }, async () => {
  const { orderFieldsFromSession } = await import("../lib/stripe-order.ts");
  const fields = orderFieldsFromSession({ ...base, total_details: { amount_tax: 0 } });
  assert.equal(fields.tax, 0);
  assert.equal(fields.subtotal, 300);
});

test("subtotal stays null when the tax is unknown", { todo: true }, async () => {
  const { orderFieldsFromSession } = await import("../lib/stripe-order.ts");
  assert.equal(
    orderFieldsFromSession({ ...base, total_details: { amount_tax: null } }).subtotal,
    null,
  );
});
