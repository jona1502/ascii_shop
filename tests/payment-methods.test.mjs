import test from "node:test";
import assert from "node:assert/strict";

// Which payment methods a checkout offers, from STRIPE_PAYMENT_METHODS.
const load = () => import("../lib/payment-methods.ts");
const todo = { todo: true };

const env = (value) => ({ STRIPE_PAYMENT_METHODS: value });

test("without a setting a checkout offers cards only, as before", todo, async () => {
  const { paymentMethods } = await load();
  for (const value of [undefined, "", "  ", ",", "card", " card , card "])
    assert.deepEqual(paymentMethods(env(value)), { methods: ["card"], ignored: [] });
});

test("cards are always offered, the others only when listed", todo, async () => {
  const { paymentMethods } = await load();
  assert.deepEqual(paymentMethods(env("paypal")).methods, ["card", "paypal"]);
  assert.deepEqual(paymentMethods(env("klarna, SEPA_Debit,link,paypal,paypal")).methods, [
    "card",
    "paypal",
    "link",
    "sepa_debit",
    "klarna",
  ]);
});

test("an unknown entry never reaches Stripe and is reported", todo, async () => {
  const { paymentMethods } = await load();
  assert.deepEqual(paymentMethods(env("paypall,paypal,sepa-debit,bancontact")), {
    methods: ["card", "paypal"],
    ignored: ["paypall", "sepa-debit", "bancontact"],
  });
});

test("an entry that could be anything is not repeated", todo, async () => {
  const { paymentMethods } = await load();
  const { ignored } = paymentMethods(env("<b>x</b>," + "a".repeat(80)));
  assert.deepEqual(ignored, ["(unreadable)"]);
});

test("a method Stripe does not offer for a session is noticed", todo, async () => {
  const { notOffered } = await load();
  assert.deepEqual(notOffered(["card"], ["card"]), []);
  assert.deepEqual(notOffered(["card", "paypal", "klarna"], ["card", "klarna"]), ["paypal"]);
  // Without the list in the answer nothing can be said.
  assert.deepEqual(notOffered(["card", "paypal"], undefined), []);
});

test("the health line names the methods and unknown entries", todo, async () => {
  const { paymentMethodStatus } = await load();
  const none = { count: 0, oldest: null };
  const now = new Date("2027-01-31T12:00:00Z");

  const cards = paymentMethodStatus({}, none, now);
  assert.equal(cards.status, "ok");
  assert.equal(cards.detail, "card");

  const more = paymentMethodStatus(env("sepa_debit"), none, now);
  assert.equal(more.status, "ok");
  assert.match(more.detail, /card, sepa_debit/);
  assert.match(more.detail, /async_payment/);

  const typo = paymentMethodStatus(env("paypall"), none, now);
  assert.equal(typo.status, "error");
  assert.match(typo.detail, /paypall/);
});

test("the health line warns about a payment that stays pending", todo, async () => {
  const { paymentMethodStatus } = await load();
  const now = new Date("2027-01-31T12:00:00Z");
  const days = (count) => new Date(now.getTime() - count * 24 * 60 * 60 * 1000);

  const young = paymentMethodStatus({}, { count: 2, oldest: days(20) }, now);
  assert.equal(young.status, "ok");
  assert.match(young.detail, /2 payments pending/);

  const stuck = paymentMethodStatus({}, { count: 1, oldest: days(22) }, now);
  assert.equal(stuck.status, "error");
  assert.match(stuck.detail, /1 payment pending/);
  assert.match(stuck.detail, /webhook/);
});
