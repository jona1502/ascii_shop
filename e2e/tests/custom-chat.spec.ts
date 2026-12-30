import { randomUUID } from "node:crypto";
import type { Browser } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { signIn, signInAsAdmin } from "../support/auth";
import { createAdmin, db, newCustomer, unique } from "../support/database";
import { expect, test } from "../support/fixtures";
import { mailsTo, waitForMail } from "../support/standins";

const news = "News about your custom wallpaper";
/** Longer than one poll of the open chat. */
const polled = { timeout: 25_000 };
const html = '<img src=x onerror="alert(1)"> <b>bold</b> https://example.test';

async function createCustomer() {
  const customer = newCustomer();
  const id = randomUUID();
  await db.user.create({
    data: {
      id,
      name: customer.name,
      email: customer.email,
      emailVerified: true,
      accounts: {
        create: {
          id: randomUUID(),
          accountId: id,
          providerId: "credential",
          password: await hashPassword(customer.password),
        },
      },
    },
  });
  return { ...customer, id };
}

/** A paid custom order in work, as the payment would leave it. */
async function createCustomOrder(user: { id: string; email: string }) {
  const order = await db.order.create({
    data: {
      stripeSessionId: `cs_test_custom_${unique()}`,
      email: user.email,
      userId: user.id,
      total: 999,
      status: "PAID",
      consentAt: new Date(),
    },
  });
  return db.customOrder.create({
    data: {
      userId: user.id,
      orderId: order.id,
      motif: "city",
      description: "Hamburg harbour at night,\nwith the cranes.",
      screen: "2560x1440",
      priceCents: 999,
      status: "IN_PROGRESS",
    },
  });
}

async function newPage(browser: Browser, options = {}) {
  const context = await browser.newContext(options);
  return context.newPage();
}

test("customer and shop talk until the customer is happy", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const customer = await createCustomer();
  const { id } = await createCustomOrder(customer);
  const admin = await createAdmin();
  const status = () =>
    db.customOrder.findUniqueOrThrow({ where: { id } }).then((o) => o.status);

  // The link of a mail leads back after signing in.
  await page.goto(`/account/custom/${id}`);
  await expect(page).toHaveURL(`/sign-in?next=/account/custom/${id}`);
  await signIn(page, customer);
  await page.goto("/account");
  await page
    .getByRole("navigation", { name: "Account" })
    .getByRole("link", { name: "Custom orders" })
    .click();
  await page.getByRole("link", { name: /Hamburg harbour/ }).click();
  await expect(page.getByText("In the works")).toBeVisible();

  const chat = page.getByRole("list", { name: "Messages" });
  const field = page.getByLabel("Your message");
  await field.fill(html);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(chat.getByText(html)).toBeVisible();
  await expect(chat.locator("img, b, a")).toHaveCount(0);
  await expect(field).toHaveValue("");

  const shop = await newPage(browser);
  await signInAsAdmin(shop, admin);
  await shop.goto("/admin/custom");
  const row = shop.getByRole("listitem").filter({ hasText: customer.email });
  await expect(row.getByText("Unread")).toBeVisible();
  await row.getByRole("link", { name: "Open chat" }).click();
  await expect(shop.getByRole("list", { name: "Messages" }).getByText(html))
    .toBeVisible();
  await expect
    .poll(async () => (await db.customOrder.findUnique({ where: { id } }))!.shopReadAt)
    .not.toBeNull();

  // Typed text survives the poll that brings the answer.
  await field.fill("Still typing");
  await shop.getByLabel("Your reply").fill("A first look.\nWhat do you think?");
  await shop.getByRole("button", { name: "Send reply" }).click();
  await expect(shop.getByText("Reply sent.")).toBeVisible();
  await shop.getByRole("button", { name: "Mark preview ready" }).click();
  await expect(shop.getByRole("button", { name: "Back to work" })).toBeVisible();

  await expect(chat.getByText("A first look.")).toBeVisible(polled);
  await expect(page.getByText("Preview ready")).toBeVisible(polled);
  await expect(field).toHaveValue("Still typing");
  await waitForMail(customer.email, news);
  const mails = (await mailsTo(customer.email)).filter((m) => m.subject === news);
  expect(mails).toHaveLength(1);
  expect(mails[0].text).not.toContain("A first look");

  await page.getByText("I'm happy with it", { exact: true }).click();
  await page.getByRole("button", { name: "Yes, approve it" }).click();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
  expect(await status()).toBe("APPROVED");
  await expect(shop.getByText("Approved, to deliver")).toBeVisible(polled);

  await field.fill("One more thing");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("In the works")).toBeVisible();
  expect(await status()).toBe("IN_PROGRESS");

  expect(
    await db.auditLog.findMany({
      where: { targetId: id },
      select: { action: true },
    }),
  ).toEqual([{ action: "custom_order.preview_ready" }]);

  // Without JavaScript the form is a plain post.
  const plain = await newPage(browser, {
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  await plain.goto(`/account/custom/${id}`);
  await plain.getByLabel("Your message").fill("Sent without scripts");
  await plain.getByRole("button", { name: "Send message" }).click();
  await expect(
    plain.getByRole("list", { name: "Messages" }).getByText("Sent without scripts"),
  ).toBeVisible();

  // Refunded: readable, but closed.
  await db.order.updateMany({
    where: { userId: customer.id },
    data: { status: "REFUNDED" },
  });
  await page.reload();
  await expect(page.getByText("This order was refunded.")).toBeVisible();
  await expect(field).toHaveCount(0);
});

test("a custom order is private", async ({ page }) => {
  const owner = await createCustomer();
  const { id } = await createCustomOrder(owner);
  const other = await createCustomer();
  await signIn(page, other);
  for (const target of [id, "unknown"]) {
    expect((await page.goto(`/account/custom/${target}`))?.status()).toBe(404);
    const api = `/api/account/custom/${target}`;
    const read = await page.request.get(api);
    expect(read.status()).toBe(404);
    expect(await read.json()).toEqual({ error: "Not found." });
    const mark = await page.request.post(api, {
      headers: { origin: new URL(page.url()).origin },
      data: {},
    });
    expect(mark.status()).toBe(404);
  }
  expect((await page.request.get(`/api/admin/custom/${id}`)).status()).toBe(403);
  await page.goto("/account");
  await expect(page.getByRole("link", { name: "Custom orders" })).toHaveCount(0);
});

test("an unpaid order says so", async ({ page }) => {
  const customer = await createCustomer();
  const draft = await db.customOrder.create({
    data: {
      userId: customer.id,
      motif: "pet",
      description: "My dog",
      priceCents: 999,
    },
  });
  await signIn(page, customer);
  await page.goto(`/account/custom/${draft.id}`);
  await expect(page.getByText("The payment for this order is missing"))
    .toBeVisible();
  await expect(page.getByRole("link", { name: "Go to the order form" }))
    .toHaveAttribute("href", "/custom");
});
