// A stored paid order whose job was never opened, for example because an older
// image handled the payment: a repeat of the event opens it.
import test from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

const secret = "whsec_x";
process.env.STRIPE_SECRET_KEY = "sk_test_x";
process.env.STRIPE_WEBHOOK_SECRET = secret;

const tables = {};
const fake = fakeDb(tables);
globalThis.prisma = fake.db;

let events = 0;
async function deliver() {
  const { POST } = await import("../app/api/webhooks/stripe/route.ts");
  const payload = JSON.stringify({
    id: `evt_${++events}`,
    object: "event",
    type: "checkout.session.completed",
    livemode: false,
    data: {
      object: {
        id: "cs_test_1",
        object: "checkout.session",
        mode: "payment",
        payment_status: "paid",
        currency: "eur",
        amount_total: 999,
        total_details: {},
        payment_intent: "pi_1",
        customer_details: { email: "a@example.test", address: {} },
        metadata: {
          source: "ascii-shop-v1",
          consent_at: "2026-12-30T10:00:00.000Z",
          item_0: JSON.stringify(["custom_c1", "komplett", 999]),
        },
      },
    },
  });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret });
  const response = await POST(
    new Request("https://shop.example/api/webhooks/stripe", {
      method: "POST",
      headers: { "stripe-signature": signature },
      body: payload,
    }),
  );
  assert.equal(response.status, 204);
}

/** The state an older image left behind: paid and mailed, the draft untouched. */
function store(status, draft = {}) {
  tables.stripeEvent = [];
  tables.order = [
    {
      id: "o1",
      stripeSessionId: "cs_test_1",
      status,
      email: "a@example.test",
      mailedAt: new Date(),
    },
  ];
  tables.customOrder = [
    {
      id: "c1",
      userId: "u1",
      status: "DRAFT",
      orderId: null,
      priceCents: 999,
      ...draft,
    },
  ];
  return () => tables.customOrder[0];
}

test("a repeat opens the job of a stored paid order", { todo: true }, async () => {
  for (const status of ["PAID", "PARTIALLY_REFUNDED"]) {
    const draft = store(status);
    await deliver();
    assert.equal(draft().status, "IN_PROGRESS", status);
    assert.equal(draft().orderId, "o1");
    draft().status = "PREVIEW";
    await deliver();
    assert.equal(draft().status, "PREVIEW");
  }
});

test("a repeat leaves other orders alone", async () => {
  for (const status of ["REFUNDED", "DISPUTED"]) {
    const draft = store(status);
    await deliver();
    assert.equal(draft().status, "DRAFT", status);
  }
  const linked = store("PAID", { status: "IN_PROGRESS", orderId: "o2" });
  await deliver();
  assert.equal(linked().orderId, "o2");
});
