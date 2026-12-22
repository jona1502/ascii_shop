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

test("the new order mail names the order only", async () => {
  const { newOrderMail } = await load();
  const mail = newOrderMail("order123", "https://shop.example/");
  assert.match(mail.subject, /new order/i);
  assert.match(mail.lines.join("\n"), /order123/);
  assert.equal(mail.url, "https://shop.example/admin/orders/order123");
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

test("each payment method problem has an alert slot of its own", { todo: true }, async () => {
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

test("the alert says which kind of payment method problem it is", { todo: true }, async () => {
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
