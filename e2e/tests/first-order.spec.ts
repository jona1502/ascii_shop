import Stripe from "stripe";
import type { APIRequestContext, Page } from "@playwright/test";
import { baseURL, webhookSecret } from "../env.ts";
import { signIn, signInAsAdmin } from "../support/auth";
import {
  createAdmin,
  createScene,
  db,
  newCustomer,
  setShopSettings,
  unique,
} from "../support/database";
import { expect, test } from "../support/fixtures";
import { labels } from "../support/labels";
import { addToCart, openCart } from "../support/shop";
import {
  changeCoupon,
  checkoutRequests,
  setSessionStatus,
  stripeDiscounts,
  type CheckoutRequest,
} from "../support/standins";
import { hashPassword } from "better-auth/crypto";
import { randomUUID } from "node:crypto";

const shots = "test-results/shots";
test.use({ viewport: { width: 1440, height: 900 } });

/** A confirmed account without orders. */
async function createCustomer() {
  const person = newCustomer();
  const id = randomUUID();
  await db.user.create({
    data: {
      id,
      name: person.name,
      email: person.email,
      emailVerified: true,
      accounts: {
        create: {
          id: randomUUID(),
          accountId: id,
          providerId: "credential",
          password: await hashPassword(person.password),
        },
      },
    },
  });
  return { ...person, id };
}

/** A first-order code made in the admin. */
async function createCode(page: Page, percent = "50") {
  await signInAsAdmin(page, await createAdmin());
  const code = `FIRST-${unique()}`.toUpperCase();
  const response = await page.request.post("/api/admin/discounts", {
    headers: { origin: baseURL },
    data: {
      code,
      percent,
      expiresOn: "",
      maxRedemptions: "",
      firstOrderOnly: true,
      requestId: randomUUID(),
    },
  });
  expect(response.ok()).toBe(true);
  await page.context().clearCookies();
  await setShopSettings({ promotionCodes: true });
  return code;
}

async function apply(page: Page, code: string) {
  await page.getByLabel("First-order code").fill(code.toLowerCase());
  await page.getByLabel("First-order code").press("Enter");
}

async function checkOut(page: Page) {
  await page.getByRole("checkbox", { name: labels.consent }).check();
  await page.getByRole("button", { name: labels.checkout }).click();
}

const onStripe = (page: Page) =>
  expect(
    page.getByRole("heading", { name: "Checkout stand-in" }),
  ).toBeVisible();

async function paidEvent(
  request: APIRequestContext,
  session: CheckoutRequest,
  email: string,
  changes: Record<string, unknown>,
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
    type: "checkout.session.completed",
    livemode: false,
    data: {
      object: {
        id: session.id,
        object: "checkout.session",
        mode: "payment",
        payment_status: "paid",
        currency: "eur",
        metadata,
        payment_intent: `pi_${unique()}`,
        customer_details: { email, address: { country: "DE" } },
        ...changes,
      },
    },
  });
  await setSessionStatus(session.id, "complete");
  return request.post("/api/webhooks/stripe", {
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

test("a first-order code from the cart to the order, once", async ({
  page,
  request,
}) => {
  const code = await createCode(page);
  const id = `first-order-${code}`;
  const { coupons, codes } = await stripeDiscounts();
  expect(coupons.find((coupon) => coupon.id === id)).toMatchObject({
    percent_off: 50,
    metadata: { kind: "first_order", code },
  });
  // Nothing that could be typed on Stripe's page.
  expect(codes.filter((entry) => entry.code === code)).toEqual([]);

  const scene = await createScene();
  await addToCart(page, scene.slug);
  await openCart(page, 1);
  await page.screenshot({ path: `${shots}/first-empty.png`, fullPage: true });
  await apply(page, "NO-SUCH-CODE");
  await expect(page.getByText(/This code is unknown/)).toBeVisible();
  await page.screenshot({ path: `${shots}/first-unknown.png`, fullPage: true });

  // As a guest: the full price, and the way to sign in.
  await apply(page, code);
  await expect(page.getByText(/with a confirmed email address/)).toBeVisible();
  await expect(page.locator("strong.price")).toHaveText("€4.50");
  await page.screenshot({ path: `${shots}/first-sign-in.png`, fullPage: true });
  await page
    .locator("#content")
    .getByRole("link", { name: "Sign in" })
    .first()
    .click();
  const customer = await createCustomer();
  const form = page.getByRole("main");
  await form.getByLabel(labels.email).fill(customer.email);
  await form.getByLabel(labels.password, { exact: true }).fill(customer.password);
  await form.getByRole("button", { name: labels.signIn }).click();
  await page.waitForURL((url) => url.pathname === "/cart");

  await expect(page.getByText(`Code ${code} (50% off)`)).toBeVisible();
  await expect(page.locator("strong.price")).toHaveText("€2.25");
  await page.screenshot({ path: `${shots}/first-applied.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.reload();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `${shots}/first-applied-390.png`,
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 900 });

  await checkOut(page);
  await onStripe(page);
  const [first] = (await checkoutRequests(scene.slug)).slice(-1);
  expect(first.params["discounts[0][coupon]"]).toBe(id);
  expect(first.params.allow_promotion_codes).toBeUndefined();
  expect(first.params["metadata[discount_code]"]).toBe(code);
  expect(first.params.customer_email).toBe(customer.email);
  const life = Number(first.params.expires_at) - Date.now() / 1000;
  expect(life).toBeGreaterThan(30 * 60);
  expect(life).toBeLessThan(32 * 60);

  // A second checkout expires the first: only one can be paid.
  await page.goto("/cart");
  await checkOut(page);
  await onStripe(page);
  const [before, second] = (await checkoutRequests(scene.slug)).slice(-2);
  expect(before.status).toBe("expired");
  expect(second.status).toBe("open");

  const response = await paidEvent(request, second, customer.email, {
    amount_total: 225,
    total_details: { amount_tax: 36, amount_discount: 225 },
    discounts: [{ coupon: id, promotion_code: null }],
  });
  expect(response.status()).toBe(204);
  expect(
    await db.order.findUniqueOrThrow({ where: { stripeSessionId: second.id } }),
  ).toMatchObject({
    status: "PAID",
    total: 225,
    discount: 225,
    codeDiscount: 225,
    discountCode: code,
  });

  const another = await createScene();
  await addToCart(page, another.slug);
  await page.goto("/cart");
  await expect(page.getByText(/you have ordered before/)).toBeVisible();
  await expect(page.locator("strong.price")).toHaveText("€4.50");
  await page.screenshot({ path: `${shots}/first-used.png`, fullPage: true });
  await checkOut(page);
  await onStripe(page);
  const [full] = (await checkoutRequests(another.slug)).slice(-1);
  expect(full.params["discounts[0][coupon]"]).toBeUndefined();
  expect(full.params.allow_promotion_codes).toBe("true");
});

test("a paid session without its webhook yet blocks the second discount", async ({
  page,
}) => {
  const code = await createCode(page);
  const customer = await createCustomer();
  await signIn(page, customer);
  const scene = await createScene();
  await addToCart(page, scene.slug);
  await openCart(page, 1);
  await apply(page, code);
  await checkOut(page);
  await onStripe(page);
  const [paid] = (await checkoutRequests(scene.slug)).slice(-1);
  await setSessionStatus(paid.id, "complete");

  await page.goto("/cart");
  await checkOut(page);
  await expect(page.getByText(/You have just ordered/)).toBeVisible();
  expect(await checkoutRequests(scene.slug)).toHaveLength(1);
});

test("earlier orders of the address, a switched off code and tiny totals", async ({
  page,
}) => {
  const code = await createCode(page, "90");
  const id = `first-order-${code}`;
  const customer = await createCustomer();
  // A refunded guest order with the same address, in other letters.
  const order = await db.order.create({
    data: {
      stripeSessionId: `cs_test_${unique()}`,
      email: customer.email.toUpperCase(),
      total: 450,
      status: "REFUNDED",
      consentAt: new Date(),
    },
  });
  await signIn(page, customer);
  const scene = await createScene();
  await addToCart(page, scene.slug);
  await openCart(page, 1);
  await apply(page, code);
  await expect(page.getByText(/you have ordered before/)).toBeVisible();

  // A failed payment is no order. 90 % off 4.50 EUR leaves less than 0.50.
  await db.order.update({
    where: { id: order.id },
    data: { status: "PENDING", paymentFailedAt: new Date() },
  });
  await page.reload();
  await expect(page.getByText(/less than €0\.50/)).toBeVisible();
  await page.getByRole("checkbox", { name: labels.consent }).check();
  await expect(
    page.getByRole("button", { name: labels.checkout }),
  ).toBeDisabled();
  await page.screenshot({
    path: `${shots}/first-too-small.png`,
    fullPage: true,
  });

  await changeCoupon(id, { times_redeemed: 1, max_redemptions: 1, valid: false });
  await page.reload();
  await expect(
    page.getByText("This code is unknown or no longer valid."),
  ).toBeVisible();
  await page.screenshot({ path: `${shots}/first-invalid.png`, fullPage: true });
  await page.getByRole("button", { name: "Remove code" }).click();
  await expect(page.getByLabel("First-order code")).toBeVisible();

  // Switched off in the settings: no field.
  await setShopSettings({ promotionCodes: false });
  await page.reload();
  await expect(page.getByLabel("First-order code")).toHaveCount(0);
});

test("guessing codes is limited and needs the shop origin", async ({
  page,
}) => {
  await setShopSettings({ promotionCodes: true });
  const send = (origin: string) =>
    page.request.post("/api/cart/code", {
      headers: { origin },
      data: { code: `GUESS-${unique()}`.toUpperCase() },
    });
  expect((await send("https://elsewhere.example")).status()).toBe(403);
  const statuses = [];
  for (let attempt = 0; attempt < 11; attempt++)
    statuses.push((await send(baseURL)).status());
  expect(statuses).toEqual([...Array(10).fill(404), 429]);
});
