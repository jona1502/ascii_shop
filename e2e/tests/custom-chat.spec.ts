import type { Browser } from "@playwright/test";
import { signIn, signInAsAdmin } from "../support/auth";
import { createCustomer, createCustomOrder } from "../support/custom";
import { createAdmin, db } from "../support/database";
import { expect, test } from "../support/fixtures";
import { mailsTo, waitForMail } from "../support/standins";

const news = "News about your custom wallpaper";
/** Longer than one poll of the open chat. */
const polled = { timeout: 25_000 };
const html = '<img src=x onerror="alert(1)"> <b>bold</b> https://example.test';

async function newPage(browser: Browser, options = {}) {
  const context = await browser.newContext(options);
  return context.newPage();
}

test("customer and shop talk, and the shop marks the order as done", async ({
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
  await expect(
    page.getByRole("heading", { name: "Custom wallpaper", level: 1 }),
  ).toBeVisible();
  await expect(page.getByText("This order is done.")).toHaveCount(0);

  const chat = page.getByRole("list", { name: "Messages" });
  const field = page.getByLabel("Your message");
  await field.fill(html);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(chat.getByText(html)).toBeVisible();
  await expect(chat.locator("img, b, a")).toHaveCount(0);
  await expect(field).toHaveValue("");

  const shop = await newPage(browser);
  await signInAsAdmin(shop, admin);
  await shop.goto("/admin/custom");
  const row = shop.getByRole("listitem").filter({ hasText: customer.email });
  await expect(row.getByText("Unread")).toBeVisible();
  await row.getByRole("link", { name: "Open order" }).click();
  await expect(shop.getByRole("list", { name: "Messages" }).getByText(html))
    .toBeVisible();
  await expect
    .poll(async () => (await db.customOrder.findUnique({ where: { id } }))!.shopReadAt)
    .not.toBeNull();

  // Typed text survives the poll that brings the answer.
  await field.fill("Still typing");
  await shop.getByLabel("Your reply").fill("A first look.\nWhat do you think?");
  await shop.getByRole("button", { name: "Send", exact: true }).click();
  await expect(shop.getByText("Reply sent.")).toBeVisible();

  await expect(chat.getByText("A first look.")).toBeVisible(polled);
  await expect(field).toHaveValue("Still typing");
  await waitForMail(customer.email, news);
  const newsMails = async () =>
    (await mailsTo(customer.email)).filter((m) => m.subject === news);
  expect(await newsMails()).toHaveLength(1);
  expect((await newsMails())[0].text).not.toContain("A first look");

  // Done: said in one line, writing stays possible, no mail of its own.
  await shop.getByRole("button", { name: "Mark as done" }).click();
  await expect(shop.getByRole("button", { name: "Reopen" })).toBeVisible();
  await expect(page.getByText("This order is done.")).toBeVisible(polled);
  await field.fill("One more thing");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(chat.getByText("One more thing")).toBeVisible();
  expect(await status()).toBe("DELIVERED");
  expect(await newsMails()).toHaveLength(1);

  await shop.getByRole("button", { name: "Reopen" }).click();
  await expect(shop.getByRole("button", { name: "Mark as done" })).toBeVisible();
  await expect(page.getByText("This order is done.")).toHaveCount(0, polled);
  expect(await status()).toBe("IN_PROGRESS");

  expect(
    await db.auditLog.findMany({
      where: { targetId: id },
      orderBy: { createdAt: "asc" },
      select: { action: true },
    }),
  ).toEqual([
    { action: "custom_order.done" },
    { action: "custom_order.reopen" },
  ]);

  // Without JavaScript the form is a plain post.
  const plain = await newPage(browser, {
    javaScriptEnabled: false,
    storageState: await page.context().storageState(),
  });
  await plain.goto(`/account/custom/${id}`);
  await plain.getByLabel("Your message").fill("Sent without scripts");
  await plain.getByRole("button", { name: "Send", exact: true }).click();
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

test("an account with paid work is not deleted", async ({ page }) => {
  const customer = await createCustomer();
  const { id } = await createCustomOrder(customer);
  await page.goto("/sign-in");
  await signIn(page, customer);
  await page.goto("/account/settings");
  const notice = page.getByText("your account cannot be deleted");
  await expect(notice).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Delete account" }),
  ).toHaveCount(0);
  // The request past the page is refused, too.
  const refused = await page.request.post("/api/auth/delete-user", {
    headers: { origin: new URL(page.url()).origin },
    data: { password: customer.password },
  });
  expect(refused.status()).toBe(400);
  expect((await refused.json()).message).toContain("cannot be deleted");

  await db.customOrder.update({
    where: { id },
    data: { status: "DELIVERED" },
  });
  await page.reload();
  await expect(notice).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Delete account" }),
  ).toBeVisible();
});
