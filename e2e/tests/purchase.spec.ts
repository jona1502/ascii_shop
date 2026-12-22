import Stripe from "stripe";
import { webhookSecret } from "../env.ts";
import { createScene, db, unique } from "../support/database";
import { download, downloadLinks } from "../support/downloads";
import { expect, test } from "../support/fixtures";
import { labels } from "../support/labels";
import { addToCart, cartLink, openCart } from "../support/shop";
import {
  checkoutRequests,
  linksIn,
  mailsTo,
  waitForMail,
} from "../support/standins";

test("a guest buys a scene and gets the download links", async ({
  page,
  request,
}) => {
  const scene = await createScene();
  const email = `guest-${unique()}@example.test`;

  await addToCart(page, scene.slug);
  await openCart(page, 1);
  await expect(page.getByRole("link", { name: scene.name })).toBeVisible();
  await page.getByRole("checkbox", { name: labels.consent }).check();
  await page.getByRole("button", { name: labels.checkout }).click();
  await expect(
    page.getByRole("heading", { name: "Checkout stand-in" }),
  ).toBeVisible();

  // What the shop asked Stripe for.
  const [session, ...more] = await checkoutRequests(scene.slug);
  expect(more).toHaveLength(0);
  const { params } = session;
  expect(params.mode).toBe("payment");
  expect(params["line_items[0][price_data][unit_amount]"]).toBe(
    String(scene.price),
  );
  expect(params["line_items[0][price_data][currency]"]).toBe("eur");
  expect(params["line_items[0][quantity]"]).toBe("1");
  expect(params["line_items[1][quantity]"]).toBeUndefined();
  expect(new URL(page.url()).pathname).toBe(`/c/pay/${session.id}`);

  // The webhook Stripe would send after the payment.
  const metadata = Object.fromEntries(
    Object.entries(params).flatMap(([key, value]) => {
      const name = /^metadata\[(.+)\]$/.exec(key)?.[1];
      return name ? [[name, value]] : [];
    }),
  );
  const payload = JSON.stringify({
    id: `evt_${unique()}`,
    object: "event",
    type: "checkout.session.completed",
    livemode: false,
    data: {
      object: {
        id: session.id,
        object: "checkout.session",
        mode: "payment",
        payment_status: "paid",
        currency: "eur",
        amount_total: scene.price,
        total_details: { amount_tax: 72 },
        payment_intent: `pi_${unique()}`,
        customer_details: { email, address: { country: "DE" } },
        metadata,
      },
    },
  });
  const webhook = (secret: string) =>
    request.post("/api/webhooks/stripe", {
      headers: {
        "content-type": "application/json",
        "stripe-signature": Stripe.webhooks.generateTestHeaderString({
          payload,
          secret,
        }),
      },
      data: payload,
    });
  const where = { stripeSessionId: session.id };

  expect((await webhook("whsec_wrong")).status()).toBe(400);
  expect(await db.order.count({ where })).toBe(0);

  expect((await webhook(webhookSecret)).status()).toBe(204);
  const order = await db.order.findUniqueOrThrow({
    where,
    include: { items: { include: { links: true } } },
  });
  expect(order).toMatchObject({ status: "PAID", email, total: scene.price });
  expect(order.mailedAt).not.toBeNull();
  expect(order.items).toMatchObject([{ scene: scene.slug, price: scene.price }]);
  expect(order.items[0].links.map(({ file }) => file).sort()).toEqual(
    scene.files.map((file) => `${scene.slug}/${file}`),
  );

  const mail = await waitForMail(email, labels.orderSubject);
  expect(mail.html).toContain(order.id);
  const links = downloadLinks(linksIn(mail));
  const contents = await Promise.all(
    links.map((link) => download(request, link)),
  );
  expect(contents.sort()).toEqual(
    scene.files.map((file) => `content of ${scene.slug}/${file}`),
  );

  // Stripe repeats events: no second order and no second mail.
  expect((await webhook(webhookSecret)).ok()).toBe(true);
  expect(await db.order.count({ where })).toBe(1);
  expect(await mailsTo(email)).toHaveLength(1);

  // Back in the shop the cart is emptied.
  await page.goto(params.success_url.replace("{CHECKOUT_SESSION_ID}", session.id));
  await expect(
    page.getByRole("heading", { name: labels.thankYou }),
  ).toBeVisible();
  await expect(page.getByText(labels.linksSent)).toBeVisible();
  await expect(cartLink(page, 0)).toBeVisible();
});
