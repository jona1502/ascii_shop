import Stripe from "stripe";
import { appEnv, webhookSecret } from "../env.ts";
import { createScene, db, setShopSettings, unique } from "../support/database";
import { expect, test } from "../support/fixtures";
import { mailsTo } from "../support/standins";

test.afterEach(async () => {
  await setShopSettings({ newOrderMail: false });
});

test("the operator gets one mail about a sale, also on a replay", async ({
  request,
}) => {
  await setShopSettings({ newOrderMail: true });
  const scene = await createScene();
  const sessionId = `cs_test_${unique()}`;
  const email = `guest-${unique()}@example.test`;
  const checkout = {
    id: sessionId,
    object: "checkout.session",
    mode: "payment",
    payment_status: "paid",
    currency: "eur",
    amount_total: scene.price,
    payment_intent: `pi_${unique()}`,
    customer_details: { email, address: { country: "DE" } },
    metadata: {
      source: "ascii-shop-v1",
      consent_at: new Date().toISOString(),
      item_0: JSON.stringify([scene.slug, "komplett", scene.price]),
    },
  };
  // Two events about one payment: the second one is not known yet either.
  const deliver = async () => {
    const payload = JSON.stringify({
      id: `evt_${unique()}`,
      object: "event",
      type: "checkout.session.completed",
      livemode: false,
      data: { object: checkout },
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
    expect(response.status()).toBe(204);
  };
  // By the link, which holds the order id.
  const sales = async () => {
    const order = await db.order.findUniqueOrThrow({
      where: { stripeSessionId: sessionId },
    });
    return (await mailsTo(appEnv.OPERATOR_EMAIL)).filter((mail) =>
      mail.html.includes(`/admin/orders/${order.id}`),
    );
  };

  await deliver();
  await expect.poll(async () => (await sales()).length).toBe(1);
  await deliver();

  // The mails are sent after the response; give a second one time to arrive.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  const [mail, ...more] = await sales();
  expect(more).toHaveLength(0);
  expect(mail.subject).toBe(`New test order: €4.50 · ${scene.name}`);
  expect(mail.text).toContain("Total paid");
  expect(mail.html + mail.text).not.toContain(email);
});
