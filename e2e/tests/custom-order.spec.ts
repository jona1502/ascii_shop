import type { APIRequestContext, Page } from "@playwright/test";
import Stripe from "stripe";
import { webhookSecret } from "../env.ts";
import { confirmByCode, signInAsAdmin, signUp } from "../support/auth";
import {
  createAdmin,
  db,
  newCustomer,
  setShopSettings,
  unique,
} from "../support/database";
import { expect, test } from "../support/fixtures";
import {
  checkoutRequestsOf,
  linksIn,
  mailsTo,
  waitForMail,
  type CheckoutRequest,
} from "../support/standins";

const submitName = "Order with obligation to pay · €9.99";
const description = "My dog Waffle on a red sofa";

const switchOn = () =>
  setShopSettings({ customOrders: true, customOrderLimit: 100 });

/** A new customer, signed up from /custom and back on it. */
async function arrive(page: Page) {
  const person = newCustomer();
  await page.goto("/custom");
  await expect(
    page.getByRole("link", { name: "Sign in to order" }),
  ).toHaveAttribute("href", "/sign-in?next=%2Fcustom");
  await signUp(page, person);
  await confirmByCode(page, person);
  await page.goto("/custom");
  const user = await db.user.findUniqueOrThrow({
    where: { email: person.email },
  });
  return { ...person, id: user.id };
}

async function fillBrief(page: Page) {
  await page.getByLabel("Kind of motif").selectOption("pet");
  await page.getByLabel("Description").fill(description);
  for (const box of await page.getByRole("checkbox").all()) await box.check();
}

async function order(page: Page) {
  await page.getByRole("button", { name: submitName }).click();
  await expect(
    page.getByRole("heading", { name: "Checkout stand-in" }),
  ).toBeVisible();
}

/** The webhook Stripe sends after the payment of this session. */
function payment(
  request: APIRequestContext,
  { id, params }: CheckoutRequest,
  email: string,
) {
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
        id,
        object: "checkout.session",
        mode: "payment",
        payment_status: "paid",
        currency: "eur",
        amount_total: 999,
        total_details: { amount_tax: 160 },
        payment_intent: `pi_${unique()}`,
        customer_details: { email, address: { country: "DE" } },
        metadata,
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

test("switched off, there is no page and no link", async ({ page }) => {
  const response = await page.goto("/custom");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("link", { name: "Custom wallpaper" }),
  ).toHaveCount(0);
  await page.goto("/category/nature");
  await expect(
    page.getByRole("link", { name: "Order a custom wallpaper" }),
  ).toHaveCount(0);
  const sitemap = await page.request.get("/sitemap.xml");
  expect(await sitemap.text()).not.toContain("/custom<");
});

test("a customer pays for a custom wallpaper and gets no links yet", async ({
  page,
  request,
  browser,
}) => {
  await switchOn();
  const customer = await arrive(page);
  await expect(
    page.getByRole("link", { name: "Custom wallpaper" }),
  ).toBeVisible();

  // Nothing is sent with fields missing, and the first one gets the focus.
  await page.getByRole("button", { name: submitName }).click();
  await expect(page.getByLabel("Kind of motif")).toBeFocused();
  await expect(page.getByText("Describe your motif.")).toBeVisible();
  expect(await checkoutRequestsOf(customer.id)).toHaveLength(0);

  await fillBrief(page);
  await order(page);
  const [first] = await checkoutRequestsOf(customer.id);
  expect(first.params["line_items[0][price_data][unit_amount]"]).toBe("999");
  expect(first.params["allowed_payment_method_types[0]"]).toBe("card");
  expect(first.params["allowed_payment_method_types[1]"]).toBeUndefined();
  expect(first.params.allow_promotion_codes).toBeUndefined();
  expect(first.params.customer_email).toBe(customer.email);

  // Cancel on the payment page: the request is still filled in.
  await page.goto(first.params.cancel_url);
  await expect(
    page.getByText("Payment cancelled. Nothing was charged."),
  ).toBeVisible();
  await expect(page.getByLabel("Description")).toHaveValue(description);
  await expect(page.getByLabel("Kind of motif")).toHaveValue("pet");
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await order(page);

  const [cancelled, second, ...more] = await checkoutRequestsOf(customer.id);
  expect(more).toHaveLength(0);
  expect(cancelled.status).toBe("expired");
  expect(second.status).toBe("open");
  const drafts = await db.customOrder.findMany({
    where: { userId: customer.id },
  });
  expect(drafts).toMatchObject([
    { status: "DRAFT", stripeSessionId: second.id, priceCents: 999 },
  ]);
  const [draft] = drafts;

  // Back before the webhook: nothing to pay again.
  const success = second.params.success_url.replace(
    "{CHECKOUT_SESSION_ID}",
    second.id,
  );
  await page.goto(success);
  await expect(page.getByText("You do not need to pay again.")).toBeVisible();

  const webhook = payment(request, second, customer.email);
  expect((await webhook()).status()).toBe(204);
  const where = { stripeSessionId: second.id };
  const paid = await db.order.findUniqueOrThrow({
    where,
    include: { items: { include: { links: true } }, customOrder: true },
  });
  expect(paid).toMatchObject({
    status: "PAID",
    total: 999,
    userId: customer.id,
    customOrder: { id: draft.id, status: "IN_PROGRESS" },
  });
  expect(paid.items).toMatchObject([
    { scene: `custom_${draft.id}`, name: "Custom wallpaper", price: 999 },
  ]);
  expect(paid.items[0].links).toEqual([]);

  const confirmations = async () =>
    (await mailsTo(customer.email)).filter(
      (mail) => mail.subject === "Order confirmation",
    );
  const mail = await waitForMail(customer.email, "Order confirmation");
  // The confirmation is the only order mail, so the order counts as mailed.
  await expect
    .poll(async () => (await db.order.findUniqueOrThrow({ where })).mailedAt)
    .not.toBeNull();
  expect(mail.html).toContain(paid.id);
  expect(mail.html).not.toContain("Waffle");
  expect(linksIn(mail).join(" ")).toContain(`/account/custom/${draft.id}`);
  expect(linksIn(mail).join(" ")).not.toContain("/download/");

  // Stripe repeats events: one order, one confirmation.
  expect((await webhook()).ok()).toBe(true);
  expect(await db.order.count({ where })).toBe(1);
  expect(await confirmations()).toHaveLength(1);

  await page.goto(success);
  await expect(
    page.getByRole("heading", { name: "Thank you for your order" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open your custom order" }),
  ).toHaveAttribute("href", `/account/custom/${draft.id}`);

  await page.goto("/account/orders");
  // In work, so its entry is open.
  await expect(page.getByText(`#${paid.id.slice(-8).toUpperCase()}`))
    .toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open the chat" }),
  ).toHaveAttribute("href", `/account/custom/${draft.id}`);
  await expect(
    page.getByRole("button", { name: "Request new links" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Download in My wallpapers" }),
  ).toHaveCount(0);

  // Asking for new links sends the confirmation again, still without any.
  const resent = await request.post("/api/orders/resend-links", {
    headers: { origin: new URL(success).origin },
    data: { orderId: paid.id, email: customer.email },
  });
  expect(resent.status()).toBe(202);
  await expect.poll(async () => (await confirmations()).length).toBe(2);
  expect(await db.downloadLink.count({
    where: { orderItem: { orderId: paid.id } },
  })).toBe(0);

  // The admin sees the job on the order and can make no links.
  const context = await browser.newContext();
  const adminPage = await context.newPage();
  await signInAsAdmin(adminPage, await createAdmin());
  await adminPage.goto(`/admin/orders/${paid.id}`);
  await expect(
    // The footer links the offer under the same name.
    adminPage.getByRole("main").getByRole("link", { name: "Custom wallpaper" }),
  ).toHaveAttribute("href", `/admin/custom/${draft.id}`);
  const renew = await adminPage.request.post(
    `/api/admin/orders/${paid.id}/renew-links`,
    { headers: { origin: new URL(success).origin }, data: {} },
  );
  expect(renew.status()).toBe(409);
  await context.close();
});

test("a payment without its draft is kept and reported", async ({
  page,
  request,
}) => {
  await switchOn();
  const customer = await arrive(page);
  await fillBrief(page);
  await order(page);
  const [session] = await checkoutRequestsOf(customer.id);
  await db.customOrder.deleteMany({ where: { userId: customer.id } });
  // The alert of this kind is limited per order, so this one is new.
  const webhook = payment(request, session, customer.email);
  expect((await webhook()).status()).toBe(204);
  const paid = await db.order.findUniqueOrThrow({
    where: { stripeSessionId: session.id },
  });
  expect(paid).toMatchObject({ status: "PAID" });
  await expect
    .poll(async () =>
      (await mailsTo("operator@example.test")).some(
        (mail) =>
          mail.subject === "[ascii_shop] Custom order payment needs a look" &&
          mail.text.includes(paid.id),
      ),
    )
    .toBe(true);
  const mail = await waitForMail(customer.email, "Order confirmation");
  expect(linksIn(mail).join(" ")).not.toContain("/download/");
});
