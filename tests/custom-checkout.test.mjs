import test from "node:test";
import assert from "node:assert/strict";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

const load = () => import("../lib/custom-checkout.ts");
const rules = () => import("../lib/custom-checkout-rules.ts");

const env = { STRIPE_SECRET_KEY: "sk_test_x" };
const account = {
  user: { id: "u1", email: "a@example.test", emailVerified: true },
};

async function request(body = {}) {
  const { customConsentText } = await import("../lib/custom-order-rules.ts");
  return {
    motif: "pet",
    description: "My dog",
    screen: "",
    rights: "on",
    consent: true,
    consentText: customConsentText,
    expectedTotal: 999,
    ...body,
  };
}

/** Stripe as far as the checkout uses it. */
function fakeStripe(statuses = {}) {
  const created = [];
  const expired = [];
  const sessions = {
    create: async (params) => {
      created.push(params);
      const id = `cs_test_new${created.length}`;
      statuses[id] = "open";
      return { id, url: `https://checkout.stripe.com/c/pay/${id}` };
    },
    retrieve: async (id) => ({ id, status: statuses[id] }),
    expire: async (id) => {
      if (statuses[id] !== "open") throw new Error("Not open.");
      statuses[id] = "expired";
      expired.push(id);
      return { id, status: "expired" };
    },
  };
  return { stripe: () => ({ checkout: { sessions } }), created, expired };
}

async function run({ tables = {}, input = {}, stripe = fakeStripe(), limit } = {}) {
  const { startCustomCheckout } = await load();
  const { defaultSettings } = await import("../lib/settings-rules.ts");
  const fake = fakeDb(tables);
  const result = await startCustomCheckout(
    {
      originOk: true,
      settings: { ...defaultSettings, customOrders: true },
      env,
      account,
      body: await request(),
      shopOrigin: "https://shop.example",
      ...input,
    },
    { db: fake.db, stripe: stripe.stripe, limit: limit ?? (async () => true) },
  );
  return { ...result, fake, stripe };
}

const open = (id, extra = {}) => ({
  id,
  userId: "u2",
  status: "IN_PROGRESS",
  orderId: `o-${id}`,
  order: { status: "PAID", stripeSessionId: "cs_test_x" },
  user: { banned: false },
  ...extra,
});
const draft = (extra = {}) => ({
  id: "c1",
  userId: "u1",
  status: "DRAFT",
  orderId: null,
  motif: "city",
  description: "Old",
  screen: "",
  priceCents: 999,
  stripeSessionId: "cs_test_old",
  ...extra,
});

test("every guard refuses before anything is written or sent", { todo: true }, async () => {
  const { defaultSettings } = await import("../lib/settings-rules.ts");
  const on = { ...defaultSettings, customOrders: true };
  const user = (changes) => ({ user: { ...account.user, ...changes } });
  const cases = [
    [403, { originOk: false }],
    [404, { settings: defaultSettings }],
    [503, { settings: { ...on, maintenanceMode: true } }],
    [503, { settings: { ...on, checkoutEnabled: false } }],
    [503, { env: { ...env, SHOP_TAX_MODE: "gross" } }],
    [503, { env: { STRIPE_SECRET_KEY: "sk_live_x", STRIPE_LIVE_MODE: "true" } }],
    [503, { env: {} }],
    [401, { account: null }],
    [403, { account: user({ emailVerified: false }) }],
    [400, { body: await request({ consent: false }) }],
    [400, { body: await request({ consentText: "something else" }) }],
    [400, { body: await request({ description: " " }) }],
    [400, { body: await request({ motif: "logo" }) }],
    [400, { body: await request({ rights: "" }) }],
    [409, { body: await request({ expectedTotal: 1 }) }],
    [400, { body: null }],
  ];
  for (const [status, input] of cases) {
    const result = await run({ input });
    assert.equal(result.status, status, JSON.stringify(input));
    assert.equal(result.fake.writes().length, 0);
    assert.equal(result.stripe.created.length, 0);
  }
  const limited = await run({ limit: async () => false });
  assert.equal(limited.status, 429);
  assert.equal(limited.fake.writes().length, 0);
  const full = await run({
    input: { settings: { ...on, customOrderLimit: 1 } },
    tables: { customOrder: [open("c9")] },
  });
  assert.equal(full.status, 409);
  assert.equal(full.stripe.created.length, 0);
});

test("the brief errors come back by field", { todo: true }, async () => {
  const result = await run({
    input: { body: await request({ description: "", rights: "" }) },
  });
  assert.deepEqual(Object.keys(result.body.errors).sort(), [
    "description",
    "rights",
  ]);
});

test("the price comes from the server only", { todo: true }, async () => {
  const { customConsentText } = await import("../lib/custom-order-rules.ts");
  const result = await run({
    input: { body: await request({ priceCents: 1, price: 1, discount: 100 }) },
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.url, "https://checkout.stripe.com/c/pay/cs_test_new1");
  const [row] = result.fake.table("customOrder");
  assert.equal(row.priceCents, 999);
  assert.equal(row.stripeSessionId, "cs_test_new1");
  const [params] = result.stripe.created;
  assert.equal(params.line_items[0].price_data.unit_amount, 999);
  assert.equal(params.line_items[0].price_data.product_data.name, "Custom wallpaper");
  assert.deepEqual(params.allowed_payment_method_types, ["card"]);
  assert.equal(params.allow_promotion_codes, undefined);
  assert.equal(params.discounts, undefined);
  assert.equal(params.customer_email, "a@example.test");
  assert.deepEqual(params.automatic_tax, { enabled: true });
  assert.ok(params.expires_at - Date.now() / 1000 <= 3600);
  assert.deepEqual(params.payment_intent_data, {
    metadata: { source: "ascii-shop-v1" },
  });
  assert.equal(params.cancel_url, "https://shop.example/custom?cancelled=1");
  assert.equal(
    params.success_url,
    "https://shop.example/checkout/success?session_id={CHECKOUT_SESSION_ID}",
  );
  const { consent_at, item_0, ...metadata } = params.metadata;
  assert.ok(Date.parse(consent_at));
  assert.deepEqual(JSON.parse(item_0), [`custom_${row.id}`, "komplett", 999]);
  assert.deepEqual(metadata, {
    source: "ascii-shop-v1",
    consent_text: customConsentText,
    user_id: "u1",
    custom_order_id: row.id,
  });
});

test("the unpaid draft is reused and its open session expired", { todo: true }, async () => {
  const stripe = fakeStripe({ cs_test_old: "open" });
  const result = await run({ tables: { customOrder: [draft()] }, stripe });
  assert.equal(result.status, 200);
  assert.deepEqual(stripe.expired, ["cs_test_old"]);
  assert.equal(stripe.created.length, 1);
  const rows = result.fake.table("customOrder");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].description, "My dog");
  assert.equal(rows[0].stripeSessionId, "cs_test_new1");
});

test("an expired session needs no second expiry", { todo: true }, async () => {
  const stripe = fakeStripe({ cs_test_old: "expired" });
  const result = await run({ tables: { customOrder: [draft()] }, stripe });
  assert.equal(result.status, 200);
  assert.deepEqual(stripe.expired, []);
});

test("a paid session is never followed by a second one", { todo: true }, async () => {
  const stripe = fakeStripe({ cs_test_old: "complete" });
  const result = await run({
    tables: { customOrder: [draft()], order: [] },
    stripe,
  });
  assert.equal(result.status, 409);
  assert.equal(result.body.account, "/account/orders");
  assert.equal(stripe.created.length, 0);
  assert.equal(result.fake.table("customOrder")[0].description, "Old");
});

test("after a refund of that payment a new draft starts", { todo: true }, async () => {
  const stripe = fakeStripe({ cs_test_old: "complete" });
  const result = await run({
    tables: {
      customOrder: [draft()],
      order: [{ id: "o1", stripeSessionId: "cs_test_old", status: "REFUNDED" }],
    },
    stripe,
  });
  assert.equal(result.status, 200);
  assert.equal(result.fake.table("customOrder").length, 2);
});

test("the consent is checked like that of the cart", { todo: true }, async () => {
  const { customConsentProblem } = await rules();
  const { customConsentText } = await import("../lib/custom-order-rules.ts");
  const { consentText } = await import("../lib/consent.ts");
  const problem = (consent, text) =>
    customConsentProblem({ consent, consentText: text });
  assert.equal(problem(true, customConsentText), null);
  assert.match(problem(false, customConsentText), /confirm/);
  assert.match(problem(true, consentText), /changed/);
  assert.match(customConsentProblem(null), /confirm/);
});

// What the webhook does with the paid order of a custom scene.
const payment = (extra = {}) => ({
  orderId: "o1",
  status: "PAID",
  scene: "custom_c1",
  price: 999,
  total: 999,
  ...extra,
});
async function pay(rows, extra) {
  const { openCustomOrder } = await import("../lib/custom-payment.ts");
  const fake = fakeDb({ customOrder: rows });
  const result = await openCustomOrder(fake.db, payment(extra));
  return { result, row: fake.table("customOrder")[0], fake };
}

test("the payment opens the draft once", { todo: true }, async () => {
  const first = await pay([draft()]);
  assert.equal(first.result, "opened");
  assert.equal(first.row.status, "IN_PROGRESS");
  assert.equal(first.row.orderId, "o1");
  const again = await pay([draft({ status: "IN_PROGRESS", orderId: "o1" })]);
  assert.equal(again.result, "replay");
  assert.equal(again.fake.writes().length, 0);
});

test("a payment that fits no draft changes nothing", { todo: true }, async () => {
  const cases = [
    ["gone", [], {}],
    ["linked", [draft({ status: "IN_PROGRESS", orderId: "o9" })], {}],
    ["amount", [draft({ priceCents: 500 })], {}],
    ["amount", [draft()], { total: 1 }],
    ["amount", [draft()], { price: 1 }],
    ["refunded", [draft()], { status: "REFUNDED" }],
  ];
  for (const [expected, rows, extra] of cases) {
    const { result, fake } = await pay(rows, extra);
    assert.equal(result, expected);
    assert.equal(fake.writes().length, 0, expected);
  }
  for (const status of ["DISPUTED", "PARTIALLY_REFUNDED"])
    assert.equal((await pay([draft()], { status })).result, "opened");
});

test("the operator is told about each payment that needs a look", { todo: true }, async () => {
  const { alertKey, alertMail } = await import("../lib/notify-rules.ts");
  for (const custom of ["gone", "linked", "amount"]) {
    const mail = alertMail(
      "custom-payment",
      { orderId: "o1", custom },
      "https://shop.example",
    );
    assert.equal(mail.url, "https://shop.example/admin/orders/o1");
    assert.match(mail.lines.join(" "), /o1/);
  }
  assert.notEqual(
    alertKey("custom-payment", { orderId: "o1" }),
    alertKey("custom-payment", { orderId: "o2" }),
  );
});
