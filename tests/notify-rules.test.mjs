import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/notify-rules.ts");

test("alerts go to OPERATOR_EMAIL, else to ADMIN_EMAIL", async () => {
  const { operatorAddress } = await load();
  assert.equal(operatorAddress({ OPERATOR_EMAIL: "ops@example.com", ADMIN_EMAIL: "a@example.com" }), "ops@example.com");
  assert.equal(operatorAddress({ OPERATOR_EMAIL: " ", ADMIN_EMAIL: " a@example.com " }), "a@example.com");
  assert.equal(operatorAddress({}), null);
});

test("an alert carries ids and a link, nothing else it was given", async () => {
  const { alertMail } = await load();
  const mail = alertMail(
    "order-mail",
    { orderId: "order123", email: "customer@example.com" },
    "https://shop.example",
  );
  const text = [mail.subject, ...mail.lines].join("\n");
  assert.match(text, /order123/);
  assert.doesNotMatch(text, /customer@example\.com/);
  assert.equal(mail.url, "https://shop.example/admin/orders/order123");

  const webhook = alertMail("webhook", { stripeEventId: "evt_1" }, undefined);
  assert.match(webhook.lines.join("\n"), /evt_1/);
  assert.equal(webhook.url, undefined);
});

test("failures are throttled per hour, the lasting backup state per day", async () => {
  const { alertWindowMs } = await load();
  assert.equal(alertWindowMs.webhook, 60 * 60 * 1000);
  assert.equal(alertWindowMs["order-mail"], 60 * 60 * 1000);
  assert.equal(alertWindowMs.backup, 24 * 60 * 60 * 1000);
});

test("only a broken backup alerts", async () => {
  const { backupNeedsAlert } = await load();
  for (const level of ["failed", "stale", "invalid"]) assert.equal(backupNeedsAlert(level), true, level);
  for (const level of ["off", "pending", "ok"]) assert.equal(backupNeedsAlert(level), false, level);
});

const sold = (name, price = 499, scene = "sakura") => ({
  scene,
  name,
  package: "komplett",
  price,
});

const paidOrder = (changes = {}) => ({
  id: "cmf0order000000001a2b3c4d",
  stripeSessionId: "cs_live_abc",
  createdAt: new Date("2026-12-24T14:05:00Z"),
  currency: "eur",
  total: 499,
  discount: null,
  codeDiscount: null,
  discountCode: null,
  discountPercent: null,
  items: [sold("Sakura")],
  ...changes,
});

const newOrder = async (changes, url = "https://shop.example/") => {
  const { newOrderMail } = await load();
  const mail = newOrderMail(paidOrder(changes), url);
  // The formatters use other kinds of space.
  return JSON.parse(JSON.stringify(mail).replace(/[\u00a0\u202f]/g, " "));
};

test("the new order subject says amount and scene", async () => {
  assert.equal((await newOrder()).subject, "New order: €4.99 · Sakura");
  const three = await newOrder({
    total: 1497,
    items: [sold("Sakura"), sold("Koi Pond"), sold("Neon Rain")],
  });
  assert.equal(three.subject, "New order: €14.97 · Sakura +2 more");
});

test("the new order mail keeps the currency of the order", async () => {
  const mail = await newOrder({ currency: "usd" });
  assert.equal(mail.subject, "New order: $4.99 · Sakura");
  assert.equal(mail.sale.total, "$4.99");
  assert.equal(mail.sale.items[0].amount, "$4.99");
});

test("the new order mail lists the sale", async () => {
  const mail = await newOrder({}, "https://shop.example/");
  assert.equal(mail.url, "https://shop.example/admin/orders/cmf0order000000001a2b3c4d");
  assert.deepEqual(mail.sale, {
    title: "New order: €4.99",
    items: [{ name: "Sakura", pack: "Wallpaper pack", amount: "€4.99" }],
    discount: null,
    total: "€4.99",
    time: "December 24, 2026 at 3:05 PM (Berlin time)",
    reference: "#1A2B3C4D",
    test: false,
  });
  assert.equal(mail.preview, "Wallpaper pack · #1A2B3C4D · December 24, 2026 at 3:05 PM (Berlin time)");
  assert.equal((await newOrder({}, undefined)).url, undefined);
});

test("discount and code show when there was one", async () => {
  const mail = await newOrder({
    total: 1000,
    discount: 497,
    codeDiscount: 300,
    discountCode: "XMAS",
    discountPercent: 10,
    items: [sold("Sakura"), sold("Koi Pond"), sold("Neon Rain")],
  });
  assert.deepEqual(mail.sale.discount, {
    label: "Discount (10% quantity discount, code XMAS)",
    amount: "€4.97",
  });
  assert.equal(mail.preview, "Sakura, Koi Pond, Neon Rain · code XMAS · #1A2B3C4D");
});

test("a free order and a test order say what they are", async () => {
  const free = await newOrder({ total: 0, discount: 499, codeDiscount: 499, items: [sold("Sakura", 0)] });
  assert.equal(free.subject, "New order: Free · Sakura");
  assert.equal(free.sale.total, "€0.00");

  const trial = await newOrder({ stripeSessionId: "cs_test_abc" });
  assert.equal(trial.subject, "New test order: €4.99 · Sakura");
  assert.equal(trial.sale.title, "New test order: €4.99");
  assert.equal(trial.sale.test, true);
});

test("a scene name cannot break the subject, and one without a name is named", async () => {
  const mail = await newOrder({ items: [sold("Sakura\r\nBcc: x@example.com\u2028\u0000!")] });
  assert.doesNotMatch(mail.subject, /[\u0000-\u001f\u2028\u2029]/);
  assert.equal(mail.subject, "New order: €4.99 · Sakura Bcc: x@example.com !");
  assert.equal((await newOrder({ items: [sold(null)] })).subject, "New order: €4.99 · sakura");
});

test("a payment method problem is mailed once a day", async () => {
  const { alertMail, alertWindowMs } = await load();
  assert.equal(alertWindowMs["payment-methods"], 24 * 60 * 60 * 1000);
  const mail = alertMail(
    "payment-methods",
    { methods: "paypal" },
    "https://shop.example",
  );
  assert.match(mail.subject, /payment method/i);
  assert.match(mail.lines.join("\n"), /paypal/);
  assert.match(mail.lines.join("\n"), /STRIPE_PAYMENT_METHODS/);
  assert.equal(mail.url, "https://shop.example/admin/settings/health");
});

test("each payment method problem has an alert slot of its own", async () => {
  const { alertKey } = await load();
  const key = (problem, methods) =>
    alertKey("payment-methods", { problem, methods });
  const slots = [
    key("unknown", "paypall"),
    key("refused", "paypal, klarna"),
    key("not-offered", "paypal"),
    key("not-offered", "klarna"),
  ];
  assert.equal(new Set(slots).size, slots.length);
  // Bounded: what is typed into the setting makes no new slot.
  assert.equal(key("unknown", "a"), key("unknown", "b"));
  assert.equal(key("refused", "paypal"), key("refused", "klarna, link"));
  assert.equal(key("not-offered", "a"), key("not-offered", "b"));
  assert.equal(alertKey("webhook", { stripeEventId: "evt_1" }), "notify:webhook");
});

test("the alert says which kind of payment method problem it is", async () => {
  const { alertMail } = await load();
  const text = (detail) =>
    alertMail("payment-methods", detail, undefined).lines.join("\n");
  assert.match(text({ problem: "unknown", methods: "paypall" }), /does not know: paypall/);
  assert.match(text({ problem: "not-offered", methods: "paypal" }), /Activate/);
  const refused = text({
    problem: "refused",
    methods: "paypal",
    reason: "Error code: parameter_invalid.",
  });
  assert.match(refused, /refused/);
  assert.match(refused, /parameter_invalid/);
});
