// The admin page of one customer: its figures, panels and long lists.
import { randomUUID } from "node:crypto";
import { signInAsAdmin } from "../support/auth";
import { createAdmin, db, newCustomer, unique } from "../support/database";
import { expect, test } from "../support/fixtures";
import { customerPageLabels as labels } from "../support/labels";

const userAgent =
  "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";

test("the customer page shows figures and keeps long lists in their panels", async ({
  page,
}) => {
  const { name, email } = newCustomer();
  const user = await db.user.create({
    data: { id: randomUUID(), name, email, emailVerified: true },
  });
  const order = (data: {
    userId?: string;
    status?: "PAID" | "PARTIALLY_REFUNDED";
    refundedAmount?: number;
  }) => ({
    email,
    stripeSessionId: `cs_test_${unique()}`,
    status: "PAID" as const,
    total: 500,
    consentAt: new Date(),
    ...data,
  });
  await db.order.createMany({
    data: [
      ...Array.from({ length: 20 }, () => order({ userId: user.id })),
      order({
        userId: user.id,
        status: "PARTIALLY_REFUNDED",
        refundedAmount: 200,
      }),
      // A guest order is listed but not counted, as in the customer list.
      order({}),
    ],
  });
  await db.session.create({
    data: {
      id: randomUUID(),
      token: randomUUID(),
      userId: user.id,
      userAgent,
      expiresAt: new Date(Date.now() + 3_600_000),
    },
  });
  const main = page.getByRole("main");
  const overflow = () =>
    page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );

  await signInAsAdmin(page, await createAdmin());
  await page.goto(`/admin/customers?q=${encodeURIComponent(email)}`);
  const listed = main.getByRole("row").filter({ hasText: email });
  await expect(listed.getByRole("cell").nth(5)).toHaveText("21");
  await expect(listed.getByRole("cell").nth(6)).toHaveText("€103.00");
  await listed.getByRole("link", { name: email }).click();

  const figure = (label: string) =>
    main
      .locator("dl > div")
      .filter({ has: page.getByText(label, { exact: true }) })
      .locator("dd");
  await expect(figure(labels.totalSpent)).toHaveText("€103.00");
  await expect(figure(labels.orders)).toHaveText("21");
  await expect(main.getByText("Not in these figures: 1 listed order")).toBeVisible();

  for (const name of [
    labels.profile,
    labels.actions,
    labels.orders,
    labels.sessions,
  ])
    await expect(main.getByRole("region", { name, exact: true })).toBeVisible();
  await expect(main.getByRole("list", { name: labels.status })).toHaveText(
    "Verified",
  );
  await expect(main.getByRole("link", { name: labels.auditLog })).toBeVisible();
  for (const name of [labels.revoke, labels.ban, labels.anonymize])
    await expect(main.getByRole("button", { name })).toBeVisible();
  await expect(main.getByRole("link", { name: labels.export })).toBeVisible();

  // The long order list scrolls in its panel and takes the keyboard.
  const orders = main.getByRole("region", { name: labels.orderList });
  await expect(orders.getByRole("row")).toHaveCount(23);
  expect(
    await orders.evaluate((box) => box.scrollHeight > box.clientHeight),
  ).toBe(true);
  await orders.focus();
  await page.keyboard.press("End");
  await expect.poll(() => orders.evaluate((box) => box.scrollTop)).toBeGreaterThan(0);

  const sessions = main.getByRole("region", { name: labels.sessionList });
  await expect(sessions.getByText(userAgent)).toBeHidden();
  await sessions.getByText("Firefox on Linux").click();
  await expect(sessions.getByText(userAgent)).toBeVisible();

  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await overflow(), `overflow at ${width}`).toBeLessThanOrEqual(0);
  }
});
