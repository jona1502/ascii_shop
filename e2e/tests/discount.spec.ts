import Stripe from "stripe";
import type { APIRequestContext, Page } from "@playwright/test";
import { webhookSecret } from "../env.ts";
import {
  createAdmin,
  createScene,
  db,
  setShopSettings,
  unique,
} from "../support/database";
import { signInAsAdmin } from "../support/auth";
import { expect, test } from "../support/fixtures";
import { labels } from "../support/labels";
import { addToCart, openCart } from "../support/shop";
import {
  checkoutRequests,
  waitForMail,
  type CheckoutRequest,
} from "../support/standins";

const steps = [
  { quantity: 2, percent: 10 },
  { quantity: 3, percent: 15 },
];

/** Three scenes of 4.50 EUR in the cart. */
async function fillCart(page: Page) {
  const scenes = [];
  for (const count of [1, 2, 3]) {
    const scene = await createScene();
    await addToCart(page, scene.slug, count);
    scenes.push(scene);
  }
  return scenes;
}

async function checkOut(page: Page, scene: string) {
  await page.getByRole("checkbox", { name: labels.consent }).check();
  await page.getByRole("button", { name: labels.checkout }).click();
  await expect(
    page.getByRole("heading", { name: "Checkout stand-in" }),
  ).toBeVisible();
  return (await checkoutRequests(scene)).at(-1)!;
}

/** A signed checkout event for what the shop asked Stripe for. */
function event(
  request: APIRequestContext,
  session: CheckoutRequest,
  changes: Record<string, unknown>,
  type = "checkout.session.completed",
) {
  const metadata = Object.fromEntries(
    Object.entries(session.params).flatMap(([key, value]) => {
      const name = /^metadata\[(.+)\]$/.exec(key)?.[1];
      return name ? [[name, value]] : [];
    }),
  );
  const payload = JSON.stringify({
    id: `evt_${unique()}`,
    object: "event",
    type,
    livemode: false,
    data: {
      object: {
        id: session.id,
        object: "checkout.session",
        mode: "payment",
        payment_status: "paid",
        currency: "eur",
        metadata,
        ...changes,
      },
    },
  });
  return () =>
    request.post("/api/webhooks/stripe", {
      headers: {
        "content-type": "application/json",
        "stripe-signature": Stripe.webhooks.generateTestHeaderString({
          payload,
          secret: webhookSecret,
        }),
      },
      data: payload,
    });
}

const orderOf = (session: CheckoutRequest) =>
  db.order.findUnique({
    where: { stripeSessionId: session.id },
    include: { items: true },
  });

for (const width of [1280, 375]) {
  test(`quantity discount and code from cart to order at ${width}px`, async ({
    page,
    request,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await setShopSettings({ quantityDiscounts: steps, promotionCodes: true });
    const scenes = await fillCart(page);
    await openCart(page, 3);
    await expect(page.getByText("Sum before discount")).toBeVisible();
    await expect(page.getByText("€13.50")).toBeVisible();
    await expect(
      page.getByText("Quantity discount (15% from 3 scenes)"),
    ).toBeVisible();
    await expect(page.getByText("€11.46")).toBeVisible();
    await expect(page.getByText("discount code on the payment")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await info.attach(`cart-${width}`, {
      body: await page.screenshot({ fullPage: true }),
      contentType: "image/png",
    });
    await page.screenshot({
      path: `test-results/shots/cart-${width}.png`,
      fullPage: true,
    });

    const session = await checkOut(page, scenes[0].slug);
    expect(session.params.allow_promotion_codes).toBe("true");
    expect(session.params["discounts[0][coupon]"]).toBeUndefined();
    for (const index of [0, 1, 2])
      expect(
        session.params[`line_items[${index}][price_data][unit_amount]`],
      ).toBe("382");

    // 11.46 minus a code of 1.00.
    const email = `code-${unique()}@example.test`;
    const paid = {
      amount_total: 1046,
      total_details: { amount_tax: 167, amount_discount: 100 },
      discounts: [{ coupon: null, promotion_code: "promo_WELCOME" }],
      payment_intent: `pi_${unique()}`,
      customer_details: { email, address: { country: "DE" } },
    };
    for (const amount_total of [1045, 1047, 1146, 0])
      expect(
        (await event(request, session, { ...paid, amount_total })()).status(),
      ).toBe(500);
    expect(await orderOf(session)).toBeNull();

    // A delayed payment first, then the money, then repeats of both.
    const waiting = event(request, session, {
      ...paid,
      payment_status: "unpaid",
    });
    expect((await waiting()).status()).toBe(204);
    expect((await orderOf(session))!.status).toBe("PENDING");
    const confirmed = event(
      request,
      session,
      paid,
      "checkout.session.async_payment_succeeded",
    );
    for (const send of [confirmed, confirmed, waiting])
      expect((await send()).ok()).toBe(true);

    const order = (await orderOf(session))!;
    expect(order).toMatchObject({
      status: "PAID",
      total: 1046,
      discount: 304,
      codeDiscount: 100,
      discountCode: "WELCOME",
      discountPercent: 15,
    });
    expect(order.items.map((item) => item.price).sort()).toEqual([
      348, 349, 349,
    ]);
    expect(order.items.map((item) => item.listPrice)).toEqual([450, 450, 450]);

    const mail = await waitForMail(email, labels.orderSubject);
    expect(mail.text).toContain("15% quantity discount, code WELCOME");
    expect(mail.text).toContain("€10.46");
    expect(mail.text).toContain("€3.04");

    await page.goto(
      session.params.success_url.replace("{CHECKOUT_SESSION_ID}", session.id),
    );
    await expect(page.getByText("Total €10.46.")).toBeVisible();

    // More than was paid cannot be recorded as refunded.
    const refund = JSON.stringify({
      id: `evt_${unique()}`,
      object: "event",
      type: "charge.refunded",
      livemode: false,
      data: {
        object: {
          object: "charge",
          payment_intent: paid.payment_intent,
          amount_refunded: 1350,
          metadata: {},
        },
      },
    });
    await request.post("/api/webhooks/stripe", {
      headers: {
        "content-type": "application/json",
        "stripe-signature": Stripe.webhooks.generateTestHeaderString({
          payload: refund,
          secret: webhookSecret,
        }),
      },
      data: refund,
    });
    expect((await orderOf(session))!.refundedAmount).toBe(1046);
  });
}

test("a code of 100 percent delivers without a payment", async ({
  page,
  request,
}) => {
  await setShopSettings({ promotionCodes: true });
  const scene = await createScene();
  await addToCart(page, scene.slug);
  await openCart(page, 1);
  await expect(page.getByText("Sum before discount")).toHaveCount(0);
  const session = await checkOut(page, scene.slug);
  const email = `free-${unique()}@example.test`;
  const send = event(request, session, {
    payment_status: "no_payment_required",
    amount_total: 0,
    total_details: { amount_tax: 0, amount_discount: 450 },
    discounts: [{ coupon: null, promotion_code: "promo_GIFT" }],
    payment_intent: null,
    customer_details: { email, address: { country: "DE" } },
  });
  expect((await send()).status()).toBe(204);
  expect((await send()).ok()).toBe(true);
  expect((await orderOf(session))!).toMatchObject({
    status: "PAID",
    total: 0,
    discount: 450,
    discountCode: "GIFT",
    paymentIntentId: null,
    items: [{ price: 0, listPrice: 450 }],
  });
  await waitForMail(email, labels.orderSubject);
});

test("a changed price is shown before anything is charged", async ({
  page,
}) => {
  await setShopSettings({ quantityDiscounts: steps });
  const scenes = await fillCart(page);
  await openCart(page, 3);
  await page.getByRole("checkbox", { name: labels.consent }).check();
  // The owner removes the discount while the cart is open.
  await setShopSettings({ quantityDiscounts: [] });
  await page.getByRole("button", { name: labels.checkout }).click();
  await expect(page.getByText("The price has changed.")).toBeVisible();
  await expect(page.getByText("€13.50")).toBeVisible();
  await expect(page.getByText("Sum before discount")).toHaveCount(0);
  expect(await checkoutRequests(scenes[0].slug)).toHaveLength(0);
  await page.getByRole("button", { name: labels.checkout }).click();
  await expect(
    page.getByRole("heading", { name: "Checkout stand-in" }),
  ).toBeVisible();
});

test("the owner sets steps and codes in the settings", async ({ page }) => {
  const admin = await createAdmin();
  await signInAsAdmin(page, admin);
  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "Add step" }).click();
  await page.getByLabel("From scenes").fill("3");
  await page.getByLabel("Percent off").fill("15");
  await page.getByRole("checkbox", { name: /Discount codes/ }).check();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
  await page.screenshot({
    path: "test-results/shots/settings.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await page.reload();
  await expect(page.getByLabel("Percent off")).toHaveValue("15");
  await page.screenshot({
    path: "test-results/shots/settings-375.png",
    fullPage: true,
  });
  const entry = await db.auditLog.findFirstOrThrow({
    where: { action: "settings.update", actorEmail: admin.email },
  });
  expect(entry.after).toMatchObject({
    quantityDiscounts: [{ quantity: 3, percent: 15 }],
    promotionCodes: true,
  });
  await page.goto("/help");
  await expect(page.getByText("15% off from 3 scenes")).toBeVisible();
});

test("account, admin and export show the stored amounts", async ({ page }) => {
  const admin = await createAdmin();
  const user = await db.user.findUniqueOrThrow({
    where: { email: admin.email },
  });
  const order = await db.order.create({
    data: {
      stripeSessionId: `cs_test_${unique()}`,
      email: admin.email,
      userId: user.id,
      status: "PAID",
      total: 665,
      tax: 106,
      subtotal: 559,
      country: "DE",
      consentAt: new Date(),
      discount: 235,
      codeDiscount: 100,
      discountCode: "WELCOME",
      discountPercent: 15,
      items: {
        create: [
          { scene: "one", package: "pack", price: 332, listPrice: 450 },
          { scene: "two", package: "pack", price: 333, listPrice: 450 },
        ],
      },
    },
  });
  const text = "Discount (15% quantity discount, code WELCOME)";
  await page.setViewportSize({ width: 375, height: 900 });
  await signInAsAdmin(page, admin);
  await page.goto("/account/orders");
  await page.locator("summary").filter({ hasText: "#" }).click();
  await expect(page.getByText(`${text}, already included: €2.35`)).toBeVisible();
  await page.goto(`/admin/orders/${order.id}`);
  await expect(page.getByText("€2.35 (15% quantity discount, code WELCOME)")).toBeVisible();
  await expect(page.getByText("List price")).toBeVisible();
  await page.screenshot({
    path: "test-results/shots/admin-order.png",
    fullPage: true,
  });
  await page.goto("/admin");
  await expect(page.getByText("Discounts given")).toBeVisible();
  const csv = await page.request.get("/api/admin/exports/orders");
  expect(await csv.text()).toContain(",6.65,0.00,EUR,PAID,2.35,WELCOME");
});
