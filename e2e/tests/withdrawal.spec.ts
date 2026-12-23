import type { Page } from "@playwright/test";
import { baseURL } from "../env.ts";
import { signInAsAdmin } from "../support/auth";
import { createAdmin, db, setShopSettings, unique } from "../support/database";
import { expect, test } from "../support/fixtures";
import { mailsTo, waitForMail } from "../support/standins";

const link = "Withdraw from contract";
const received = "We received your withdrawal declaration";
const done = "We received your declaration";

// The limit per network is shared by every test of this file.
test.beforeEach(async () => {
  await db.rateLimit.deleteMany({ where: { key: { startsWith: "withdraw:" } } });
});

/** Fills the first step and stops in front of "Confirm withdrawal". */
async function review(page: Page, email: string, orderNumber: string) {
  await page.goto("/withdraw");
  await page.getByLabel("Your name").fill("Ada Example");
  await page.getByLabel("Order number").fill(orderNumber);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue" }).click();
  const confirm = page.getByRole("button", { name: "Confirm withdrawal" });
  await expect(confirm).toBeVisible();
  return confirm;
}

test("switched off, the withdrawal function does not exist", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: link })).toHaveCount(0);
  expect((await page.goto("/withdraw"))?.status()).toBe(404);
});

// Without JavaScript: both steps are plain form posts.
for (const javaScriptEnabled of [true, false]) {
  test.describe(`javascript ${javaScriptEnabled}`, () => {
    test.use({ javaScriptEnabled });

    test("a guest withdraws in two steps and gets a receipt", async ({
      page,
    }) => {
      await setShopSettings({ withdrawalFunction: true });
      const email = `withdraw-${unique()}@example.test`;
      const orderNumber = `unknown-${unique()}`;
      await page.goto("/");
      await page.getByRole("link", { name: link }).click();
      await page.getByLabel("Your name").fill("Ada Example");
      await page.getByLabel("Order number").fill(orderNumber);
      await page.getByLabel("Email address").fill(email);
      await page.getByRole("button", { name: "Continue" }).click();

      const confirm = page.getByRole("button", { name: "Confirm withdrawal" });
      await expect(confirm).toBeVisible();
      expect(await db.withdrawal.count({ where: { email } })).toBe(0);
      await confirm.click();
      await expect(page.getByRole("heading", { name: done })).toBeVisible();
      // True also when the mail limit holds the mail back.
      await expect(
        page.getByText("A confirmation by email normally follows right away"),
      ).toBeVisible();

      const mail = await waitForMail(email, received);
      expect(mail.text).toContain(orderNumber);
      expect(mail.text).toContain("Received on");
      expect(await db.withdrawal.count({ where: { email } })).toBe(1);
    });
  });
}

test.describe("an identical repeat", () => {
  test.use({ javaScriptEnabled: false });

  test("stores and mails once, also when sent in parallel", async ({
    page,
    context,
  }) => {
    await setShopSettings({ withdrawalFunction: true });
    const email = `withdraw-${unique()}@example.test`;
    const orderNumber = `unknown-${unique()}`;
    const pages = [page, await context.newPage(), await context.newPage()];
    const buttons = [];
    for (const tab of pages)
      buttons.push(await review(tab, email, orderNumber));
    await Promise.all(buttons.map((button) => button.click()));
    for (const tab of pages)
      await expect(tab.getByRole("heading", { name: done })).toBeVisible();

    // Reloading the result page sends the form again.
    const again = page.waitForRequest((request) => request.method() === "POST");
    await page.reload();
    await again;
    await expect(page.getByRole("heading", { name: done })).toBeVisible();

    await waitForMail(email, received);
    // Mails leave after the response: give a second one the time to show up.
    await page.waitForTimeout(1500);
    expect(await mailsTo(email)).toHaveLength(1);
    expect(await db.withdrawal.count({ where: { email } })).toBe(1);
  });
});

/** Lets every read of the settings fail while `run` is busy. */
async function withoutSettings(run: () => Promise<void>) {
  await db.$executeRawUnsafe('ALTER TABLE "Setting" RENAME TO "Setting_away"');
  try {
    await run();
  } finally {
    await db.$executeRawUnsafe('ALTER TABLE "Setting_away" RENAME TO "Setting"');
  }
}

for (const javaScriptEnabled of [true, false]) {
  test.describe(`unreadable settings, javascript ${javaScriptEnabled}`, () => {
    test.use({ javaScriptEnabled });

    test("the sender learns that nothing was received", async ({ page }) => {
      await setShopSettings({ withdrawalFunction: true });
      const email = `withdraw-${unique()}@example.test`;
      const confirm = await review(page, email, `unknown-${unique()}`);
      await withoutSettings(async () => {
        await confirm.click();
        const alert = page.getByRole("main").getByRole("alert");
        await expect(alert).toContainText("has not been received");
        await expect(alert).toContainText("imprint");
      });
      expect(await db.withdrawal.count({ where: { email } })).toBe(0);
    });
  });
}

test.describe("switched off after the first step", () => {
  test.use({ javaScriptEnabled: false });

  test("confirming answers 404", async ({ page }) => {
    await setShopSettings({ withdrawalFunction: true });
    const email = `withdraw-${unique()}@example.test`;
    const confirm = await review(page, email, `unknown-${unique()}`);
    await setShopSettings({ withdrawalFunction: false });
    const answer = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await confirm.click();
    expect((await answer).status()).toBe(404);
    expect(await db.withdrawal.count({ where: { email } })).toBe(0);
  });
});

test("the admin sees a declaration and marks it handled", async ({ page }) => {
  const email = `withdraw-${unique()}@example.test`;
  const { id } = await db.withdrawal.create({
    data: { name: "Ada Example", email, orderNumber: "1", orderKey: "1" },
  });
  await signInAsAdmin(page, await createAdmin());
  await page.goto("/admin/withdrawals");
  const card = page.getByRole("listitem").filter({ hasText: email });
  await expect(card.getByText("No order with this number")).toBeVisible();
  await card.getByRole("button", { name: "Mark as handled" }).click();
  await expect(card).toHaveCount(0);
  expect(
    await db.auditLog.count({
      where: { action: "withdrawal.handle", targetId: id },
    }),
  ).toBe(1);
});

test("no confirmation goes to an anonymized address", async ({ page }) => {
  const email = `deleted-${unique()}@anonymized.invalid`;
  const { id } = await db.withdrawal.create({
    data: { name: "", email, orderNumber: "1", orderKey: "1" },
  });
  await signInAsAdmin(page, await createAdmin());
  await page.goto("/admin/withdrawals");
  const card = page.getByRole("listitem").filter({ hasText: email });
  await expect(
    card.getByRole("button", { name: "Mark as handled" }),
  ).toBeVisible();
  await expect(
    card.getByRole("button", { name: "Send confirmation" }),
  ).toHaveCount(0);
  const response = await page.request.post(
    `/api/admin/withdrawals/${id}/confirmation`,
    { headers: { origin: baseURL }, data: {} },
  );
  expect(response.status()).toBe(409);
  expect(await db.emailLog.count({ where: { to: email } })).toBe(0);
});

test("anonymizing clears the other address of an own declaration only", async ({
  page,
}) => {
  const id = unique();
  const customer = await db.user.create({
    data: {
      id: `customer-${id}`,
      name: `Ada ${id}`,
      email: `ada-${id}@example.test`,
    },
  });
  const order = await db.order.create({
    data: {
      id: `order${id}`,
      stripeSessionId: `cs_test_${id}`,
      userId: customer.id,
      email: customer.email,
      total: 450,
      consentAt: new Date(),
    },
  });
  const other = `ada-work-${id}@example.test`;
  const stranger = `mallory-${id}@example.test`;
  for (const [name, email] of [
    [customer.name, other],
    ["Mallory", stranger],
  ]) {
    await db.withdrawal.create({
      data: { name, email, orderNumber: order.id, orderKey: order.id },
    });
    // As the shop logs a mail to an address that is not the one of the order.
    await db.emailLog.create({
      data: { kind: "withdrawal", status: "sent", to: email },
    });
  }
  // Only mails of declarations are searched by this address.
  await db.emailLog.create({
    data: { kind: "order", status: "sent", to: other, orderId: `x${id}` },
  });

  await signInAsAdmin(page, await createAdmin());
  const response = await page.request.post(
    `/api/admin/customers/${customer.id}/anonymize`,
    { headers: { origin: baseURL }, data: { confirm: customer.email } },
  );
  expect(response.status()).toBe(200);
  expect(
    await db.emailLog.count({ where: { kind: "withdrawal", to: other } }),
  ).toBe(0);
  expect(await db.emailLog.count({ where: { to: stranger } })).toBe(1);
  expect(await db.emailLog.count({ where: { to: other } })).toBe(1);
});
