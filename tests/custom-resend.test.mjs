// A manual resend must not stand in for the first confirmation of a custom
// order: only that one carries the legal texts.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

process.env.STRIPE_SECRET_KEY = "sk_test_x";
process.env.BETTER_AUTH_URL = "https://shop.example";
process.env.RESEND_API_KEY = "re_x";
process.env.EMAIL_FROM = "shop@example.test";

const fake = fakeDb({
  order: [
    {
      id: "o1",
      stripeSessionId: "cs_test_1",
      status: "PAID",
      email: "a@example.test",
      userId: "u1",
      createdAt: new Date("2026-12-30T10:00:00Z"),
      consentAt: new Date("2026-12-30T09:59:00Z"),
      consentText: "I ask you to start.",
      currency: "eur",
      total: 999,
      mailedAt: null,
      customOrder: { id: "c1" },
    },
  ],
  customOrder: [{ id: "c1", orderId: "o1", status: "IN_PROGRESS" }],
});
globalThis.prisma = fake.db;

test("a resend sends the first confirmation if it never went out", { todo: true }, async (t) => {
  const keys = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    keys.push(new Headers(init.headers).get("idempotency-key"));
    return Response.json({ id: "mail1" });
  });
  const { resendCustomOrderMail, deliverOrderMail } = await import(
    "../lib/order-delivery.ts"
  );
  assert.equal(await resendCustomOrderMail("o1"), "sent");
  // The retry of Stripe finds it sent.
  assert.equal(await deliverOrderMail("o1"), "already");
  assert.equal(await resendCustomOrderMail("o1"), "sent");
  assert.equal(keys.length, 2);
  assert.match(keys[0], /^custom-confirmation\/o1\//);
  assert.equal(keys[1], null);
});

test("both resend routes go through it", { todo: true }, () => {
  for (const route of [
    "../app/api/admin/orders/[id]/resend-mail/route.ts",
    "../app/api/orders/resend-links/route.ts",
  ]) {
    const source = readFileSync(new URL(route, import.meta.url), "utf8");
    assert.match(source, /resendCustomOrderMail\(order\.id\)/);
    assert.doesNotMatch(source, /sendCustomOrderMail/);
  }
});
