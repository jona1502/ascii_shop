import { signInAsAdmin } from "../support/auth";
import { createAdmin, db, setShopSettings, unique } from "../support/database";
import { expect, test } from "../support/fixtures";
import { waitForMail } from "../support/standins";

const link = "Withdraw from contract";
const received = "We received your withdrawal declaration";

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
      await expect(
        page.getByRole("heading", { name: "We received your declaration" }),
      ).toBeVisible();

      const mail = await waitForMail(email, received);
      expect(mail.text).toContain(orderNumber);
      expect(mail.text).toContain("Received on");
      expect(await db.withdrawal.count({ where: { email } })).toBe(1);
    });
  });
}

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
