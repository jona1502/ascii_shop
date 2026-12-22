// Delayed payment methods: a campaign purchase counts when the money arrives.
import type { APIRequestContext } from "@playwright/test";
import Stripe from "stripe";
import { webhookSecret } from "../env.ts";
import { createScene, db, unique } from "../support/database";
import { expect, test } from "../support/fixtures";

const setCounting = (on: boolean) =>
  db.setting.upsert({
    where: { key: "campaignPurchases" },
    create: { key: "campaignPurchases", value: on },
    update: { value: on },
  });

// A channel no other test buys through.
const purchases = async () =>
  (
    await db.campaignPurchase.aggregate({
      where: { channel: "pinterest" },
      _sum: { count: true },
    })
  )._sum.count ?? 0;

type Scene = Awaited<ReturnType<typeof createScene>>;

async function checkoutOf(scene: Scene) {
  const id = `cs_test_${unique()}`;
  return {
    id,
    object: "checkout.session",
    mode: "payment",
    currency: "eur",
    amount_total: scene.price,
    payment_intent: `pi_${unique()}`,
    customer_details: {
      email: `delayed-${unique()}@example.test`,
      address: { country: "DE" },
    },
    metadata: {
      source: "ascii-shop-v1",
      consent_at: new Date().toISOString(),
      channel: "pinterest",
      item_0: JSON.stringify([scene.slug, "complete", scene.price]),
    },
  };
}

type Session = Awaited<ReturnType<typeof checkoutOf>>;

/** Sends a signed event; the same `eventId` is a redelivery by Stripe. */
function sender(request: APIRequestContext, session: Session) {
  return async (
    type: "completed" | "async_payment_succeeded" | "async_payment_failed",
    paid: boolean,
    eventId = `evt_${unique()}`,
  ) => {
    const payload = JSON.stringify({
      id: eventId,
      object: "event",
      type: `checkout.session.${type}`,
      livemode: false,
      data: { object: { ...session, payment_status: paid ? "paid" : "unpaid" } },
    });
    const response = await request.post("/api/webhooks/stripe", {
      headers: {
        "content-type": "application/json",
        "stripe-signature": Stripe.webhooks.generateTestHeaderString({
          payload,
          secret: webhookSecret,
        }),
      },
      data: payload,
    });
    expect(response.ok(), `${type} ${response.status()}`).toBe(true);
  };
}

const status = async (session: Session) =>
  (await db.order.findUniqueOrThrow({ where: { stripeSessionId: session.id } }))
    .status;

test.beforeEach(async () => {
  await setCounting(true);
});
test.afterEach(async () => {
  await setCounting(false);
});

test.fixme("an immediate payment counts once, also for parallel events", async ({
  request,
}) => {
  const session = await checkoutOf(await createScene());
  const send = sender(request, session);
  const before = await purchases();
  const event = `evt_${unique()}`;
  await Promise.all([
    send("completed", true, event),
    send("completed", true, event),
    send("completed", true),
  ]);
  await send("completed", true, event);
  expect(await purchases()).toBe(before + 1);
});

test.fixme("a delayed payment counts when it is confirmed, and only once", async ({
  request,
}) => {
  const session = await checkoutOf(await createScene());
  const send = sender(request, session);
  const before = await purchases();
  await send("completed", false);
  await send("completed", false);
  expect(await status(session)).toBe("PENDING");
  expect(await purchases()).toBe(before);

  await Promise.all([
    send("async_payment_succeeded", true),
    send("async_payment_succeeded", true),
  ]);
  await send("completed", false);
  expect(await status(session)).toBe("PAID");
  expect(await purchases()).toBe(before + 1);
});

test.fixme("a failed payment does not count", async ({ request }) => {
  const session = await checkoutOf(await createScene());
  const send = sender(request, session);
  const before = await purchases();
  await send("completed", false);
  await send("async_payment_failed", false);
  await send("async_payment_failed", false);
  expect(await status(session)).toBe("PENDING");
  expect(await purchases()).toBe(before);
});

test.fixme("nothing counts when counting is off by the time the money arrives", async ({
  request,
}) => {
  const session = await checkoutOf(await createScene());
  const send = sender(request, session);
  const before = await purchases();
  await send("completed", false);
  await setCounting(false);
  await send("async_payment_succeeded", true);
  expect(await status(session)).toBe("PAID");
  expect(await purchases()).toBe(before);
});
