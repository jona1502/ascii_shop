// Where a custom order shows up: the admin list, page and overview, and the
// orders of the account.
import { signIn, signInAsAdmin } from "../support/auth";
import { createCustomer, createCustomOrder } from "../support/custom";
import { createAdmin, db } from "../support/database";
import { expect, test } from "../support/fixtures";

const reference = (id: string) => `#${id.slice(-8).toUpperCase()}`;

test("the shop sees who ordered what", async ({ page }) => {
  const customer = await createCustomer();
  const { id, orderId } = await createCustomOrder(customer);
  await db.customOrder.update({
    where: { id },
    data: { lastMessageAt: new Date() },
  });
  await db.customMessage.create({
    data: { customOrderId: id, author: "CUSTOMER", body: "Any news?" },
  });
  await signInAsAdmin(page, await createAdmin());

  const overview = page.getByRole("region", { name: "Custom orders" });
  await expect(overview.getByText("In progress")).toBeVisible();
  await expect(overview.getByText("Unread")).toBeVisible();
  await overview.getByRole("link", { name: "Open custom orders" }).click();

  const row = page.getByRole("listitem").filter({ hasText: customer.email });
  for (const text of [
    customer.name,
    "Hamburg harbour",
    "City",
    "2K (2560x1440)",
    "In progress",
    "Paid · €9.99",
    "Customer: Any news?",
    "Unread",
    "Test",
  ])
    await expect(row.getByText(text).first()).toBeVisible();
  // The whole row opens the order, not only its link.
  await expect(row.getByRole("link", { name: "Open order" })).toBeVisible();
  await row.click({ position: { x: 20, y: 20 } });

  const who = page.getByRole("region", { name: "Customer" });
  await expect(who.getByText(customer.name)).toBeVisible();
  await expect(who.getByText("Germany (DE)")).toBeVisible();
  await expect(
    who.getByRole("link", { name: customer.email }),
  ).toHaveAttribute("href", `/admin/customers/${customer.id}`);
  const wish = page.getByRole("region", { name: "What they want" });
  await expect(wish.getByText("with the cranes.")).toBeVisible();
  await expect(wish.getByText("2K (2560x1440)")).toBeVisible();
  const payment = page.getByRole("region", { name: "Order and payment" });
  await expect(payment.getByRole("link", { name: orderId! })).toHaveAttribute(
    "href",
    `/admin/orders/${orderId}`,
  );
  await expect(payment.getByText("€9.99")).toBeVisible();

  // On a phone the wish comes before the chat.
  await page.setViewportSize({ width: 390, height: 844 });
  const chat = page.getByRole("heading", { name: "Chat" });
  expect((await wish.boundingBox())!.y).toBeLessThan(
    (await chat.boundingBox())!.y,
  );

  // The account is gone, the order stays.
  await db.user.delete({ where: { id: customer.id } });
  await page.reload();
  await expect(who.getByText("Deleted account")).toBeVisible();
  await expect(who.getByRole("link")).toHaveCount(0);
});

test("the custom order is an order of the account", async ({ page }) => {
  const customer = await createCustomer();
  const { id, orderId } = await createCustomOrder(customer);
  await db.customOrder.update({
    where: { id },
    data: { lastMessageAt: new Date() },
  });

  await page.goto("/account/custom");
  await expect(page).toHaveURL("/sign-in?next=/account/orders");
  await signIn(page, customer);
  await page.goto("/account/custom");
  await expect(page).toHaveURL("/account/orders");
  const nav = page.getByRole("navigation", { name: "Account" });
  await expect(nav.getByRole("link", { name: "Custom orders" })).toHaveCount(0);

  const entry = page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ hasText: reference(orderId!) });
  await expect(entry.getByText("New message")).toBeVisible();
  for (const text of [
    "City",
    "2K (2560x1440)",
    "with the cranes.",
    "In progress",
  ])
    await expect(entry.getByText(text).first()).toBeVisible();
  await entry.getByRole("link", { name: "Open the chat" }).click();

  await expect(page).toHaveURL(`/account/custom/${id}`);
  await expect(nav.getByRole("link", { name: "Orders" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const brief = page.getByRole("region", { name: "Your brief" });
  await expect(brief.getByText("€9.99")).toBeVisible();
  await expect(brief.getByText("Paid")).toBeVisible();
  await page.getByRole("link", { name: "Back to orders" }).click();
  await expect(page).toHaveURL("/account/orders");

  // Done and read: closed. Refunded: no work is claimed.
  await db.customOrder.update({
    where: { id },
    data: { status: "DELIVERED", customerReadAt: new Date() },
  });
  await page.reload();
  await expect(entry.getByRole("link", { name: "Open the chat" })).toBeHidden();
  await expect(entry.getByText("New message")).toHaveCount(0);
  await db.customOrder.update({
    where: { id },
    data: { status: "IN_PROGRESS" },
  });
  await db.order.update({
    where: { id: orderId! },
    data: { status: "REFUNDED" },
  });
  await page.reload();
  await entry.getByText(reference(orderId!)).click();
  await expect(entry.getByText("Refunded").first()).toBeVisible();
  await expect(entry.getByText("In progress")).toHaveCount(0);
});

test("orders show nothing of another customer", async ({ page }) => {
  const owner = await createCustomer();
  const { orderId } = await createCustomOrder(owner);
  await signIn(page, await createCustomer());
  await page.goto("/account/orders");
  await expect(page.getByText("You have no orders yet.")).toBeVisible();
  await expect(page.getByText("Hamburg harbour")).toHaveCount(0);
  await expect(page.getByText(reference(orderId!))).toHaveCount(0);
});
