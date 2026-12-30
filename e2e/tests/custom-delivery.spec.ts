// From the order of a custom wallpaper to the download of its files.
import type { APIRequestContext, Page } from "@playwright/test";
import Stripe from "stripe";
import { packFileNames } from "../../lib/pack-files";
import { webhookSecret } from "../env.ts";
import { confirmByCode, signInAsAdmin, signUp } from "../support/auth";
import {
  createAdmin,
  db,
  newCustomer,
  setShopSettings,
  unique,
} from "../support/database";
import { download, downloadLinks } from "../support/downloads";
import { expect, test } from "../support/fixtures";
import {
  checkoutRequestsOf,
  linksIn,
  readStorage,
  storeObject,
  waitForMail,
  type CheckoutRequest,
} from "../support/standins";

/** Longer than one poll of the open chat. */
const polled = { timeout: 25_000 };
const downloadMail = "Order confirmation and downloads";

/** The webhook Stripe sends after the payment of this session. */
async function pay(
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
  const response = await request.post("/api/webhooks/stripe", {
    headers: {
      "stripe-signature": new Stripe("sk_test_x").webhooks.generateTestHeaderString(
        { payload, secret: webhookSecret },
      ),
    },
    data: payload,
  });
  expect(response.status()).toBe(204);
}

/** A new customer who has ordered and paid a custom wallpaper. */
async function orderAndPay(page: Page, request: APIRequestContext) {
  await setShopSettings({ customOrders: true, customOrderLimit: 100 });
  const person = newCustomer();
  await page.goto("/custom");
  await signUp(page, person);
  await confirmByCode(page, person);
  await page.goto("/custom");
  const { id: userId } = await db.user.findUniqueOrThrow({
    where: { email: person.email },
  });
  await page.getByLabel("Kind of motif").selectOption("city");
  await page.getByLabel("Description").fill("Hamburg harbour at night");
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await page
    .getByRole("button", { name: "Order with obligation to pay · €9.99" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Checkout stand-in" }),
  ).toBeVisible();
  const [session] = await checkoutRequestsOf(userId);
  await pay(request, session, person.email);
  const { id, orderId } = await db.customOrder.findFirstOrThrow({
    where: { userId },
  });
  return { ...person, id, orderId: orderId!, session };
}

/** What `scripts/publish-scene --private` leaves in the private bucket. */
async function upload(id: string, names = packFileNames(`custom_${id}`)) {
  for (const name of names)
    await storeObject(
      `custom_${id}/${name}`,
      `content of ${name}`,
      name.endsWith(".mp4") ? "video/mp4" : "image/png",
    );
}

async function adminPage(page: Page) {
  const context = await page.context().browser()!.newContext();
  const shop = await context.newPage();
  await signInAsAdmin(shop, await createAdmin());
  return shop;
}

const panel = (shop: Page) => shop.getByRole("region", { name: "Delivery" });
const deliver = (shop: Page) =>
  panel(shop).getByRole("button", { name: "Deliver files" });

test("a custom wallpaper from the order to the download", async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const { id, orderId, email, session } = await orderAndPay(page, request);
  const slug = `custom_${id}`;

  await page.goto(`/account/custom/${id}`);
  await page.getByLabel("Your message").fill("With the cranes, please.");
  await page.getByRole("button", { name: "Send message" }).click();
  const chat = page.getByRole("list", { name: "Messages" });
  await expect(chat.getByText("With the cranes, please.")).toBeVisible();

  const shop = await adminPage(page);
  await shop.goto(`/admin/custom/${id}`);
  // Nothing in storage yet.
  await expect(panel(shop).getByText("Missing")).toHaveCount(10);
  await expect(deliver(shop)).toBeDisabled();
  await shop.getByLabel("Your reply").fill("Here is a first look.");
  await shop.getByRole("button", { name: "Send reply" }).click();
  await shop.getByRole("button", { name: "Mark preview ready" }).click();
  await expect(shop.getByRole("button", { name: "Back to work" })).toBeVisible();

  await expect(page.getByText("Preview ready")).toBeVisible(polled);
  await page.getByText("I'm happy with it", { exact: true }).click();
  await page.getByRole("button", { name: "Yes, approve it" }).click();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();

  await upload(id);
  await shop.reload();
  await expect(panel(shop).getByText("Missing")).toHaveCount(0);
  await deliver(shop).click();
  await expect(panel(shop).getByText(/^Delivered /)).toBeVisible();

  const mail = await waitForMail(email, downloadMail);
  const links = downloadLinks(linksIn(mail));
  expect(links).toHaveLength(10);
  expect(await download(request, links[0])).toContain("content of custom_");

  // The account: a placeholder, the chat, no product page.
  await page.goto("/account");
  const card = page.getByRole("article").filter({ hasText: "Custom wallpaper" });
  await expect(card.getByRole("link", { name: "Open the chat" })).toHaveAttribute(
    "href",
    `/account/custom/${id}`,
  );
  await expect(card.locator("img, video, a[href^='/product']")).toHaveCount(0);
  await expect(card.getByRole("button", { name: /^Download/ })).toHaveCount(10);
  const item = await db.orderItem.findFirstOrThrow({ where: { orderId } });
  const file = `${slug}-1920x1080.mp4`;
  const fromAccount = () =>
    page.request.post("/api/account/download", {
      headers: { origin: new URL(page.url()).origin },
      data: { item: item.id, file },
    });
  const content = async () => {
    const response = await fromAccount();
    expect(response.status()).toBe(200);
    return (await readStorage(new URL((await response.json()).url))).text();
  };
  expect(await content()).toBe(`content of ${file}`);

  // A corrected file under the same name reaches the customer.
  await storeObject(`${slug}/${file}`, "corrected", "video/mp4");
  expect(await content()).toBe("corrected");

  await page.goto("/account/orders");
  await page.getByText(`#${orderId.slice(-8).toUpperCase()}`).click();
  await expect(
    page.getByRole("link", { name: "Download in My wallpapers" }),
  ).toBeVisible();
  await page.goto(`/account/custom/${id}`);
  await expect(
    page.getByRole("link", { name: "Download them in My wallpapers" }),
  ).toHaveAttribute("href", "/account");
  await page.goto(`/checkout/success?session_id=${session.id}`);
  await expect(page.getByText("Your wallpaper has been delivered.")).toBeVisible();

  // The private package is nowhere in the shop.
  for (const path of [`/product/${slug}`, "/category/custom-orders"])
    expect((await page.request.get(path)).status(), path).toBe(404);
  for (const path of ["/", "/sitemap.xml", "/category/nature"]) {
    const body = await (await page.request.get(path)).text();
    expect(body, path).not.toContain(slug);
    expect(body, path).not.toContain("custom-orders");
  }
  const added = await page.request.post("/api/cart", {
    headers: { origin: new URL(page.url()).origin },
    data: { scene: slug, package: "komplett" },
  });
  expect(added.ok()).toBe(false);
  await shop.goto("/admin/catalog");
  const row = shop.getByRole("row").filter({ hasText: slug });
  await expect(row.getByText("Private")).toBeVisible();
  await expect(row.getByRole("button")).toHaveCount(0);
  await row.getByRole("link", { name: "View" }).click();
  await expect(shop.getByText("It is never for sale")).toBeVisible();
  await expect(shop.getByRole("button", { name: /save|publish/i })).toHaveCount(0);

  // A refund ends the access as for every order.
  await db.order.update({ where: { id: orderId }, data: { status: "REFUNDED" } });
  expect((await fromAccount()).status()).toBe(404);
  await shop.context().close();
});

test("delivery without approval asks, a refund blocks it", async ({
  page,
  request,
}) => {
  const { id, orderId, email } = await orderAndPay(page, request);
  const names = packFileNames(`custom_${id}`);
  await upload(id, names.slice(1));
  const shop = await adminPage(page);
  await shop.goto(`/admin/custom/${id}`);
  await expect(panel(shop).getByText("Missing")).toHaveCount(1);
  await expect(deliver(shop)).toBeDisabled();
  await upload(id, names.slice(0, 1));

  await db.order.update({ where: { id: orderId }, data: { status: "REFUNDED" } });
  await shop.reload();
  await expect(panel(shop).getByText(/refunded or disputed/)).toBeVisible();
  await expect(deliver(shop)).toBeDisabled();
  const refused = await shop.request.post(`/api/admin/custom/${id}/deliver`, {
    headers: { origin: new URL(shop.url()).origin },
    data: { confirm: true },
  });
  expect(refused.status()).toBe(409);
  await db.order.update({ where: { id: orderId }, data: { status: "PAID" } });

  await shop.reload();
  await deliver(shop).click();
  const dialog = shop.getByRole("dialog", { name: "Deliver without approval?" });
  await dialog.getByRole("button", { name: "Deliver anyway" }).click();
  await expect(panel(shop).getByText(/^Delivered /)).toBeVisible();
  await waitForMail(email, downloadMail);
  await shop.context().close();
});
