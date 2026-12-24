// The account area: library, account downloads without expiry, and who is refused.
import { randomInt } from "node:crypto";
import { request, type APIRequestContext, type Page } from "@playwright/test";
import { baseURL } from "../env.ts";
import { signIn } from "../support/auth";
import { createAdmin, createScene, db, unique } from "../support/database";
import { expect, test } from "../support/fixtures";
import { readStorage } from "../support/standins";

type Scene = Awaited<ReturnType<typeof createScene>>;

async function createCustomer() {
  const person = await createAdmin();
  const user = await db.user.update({
    where: { email: person.email },
    data: { role: "user" },
  });
  return { ...person, id: user.id };
}

/** A paid order whose mail links have expired long ago. */
async function createOrder(
  customer: { id: string; email: string },
  scene: Scene,
  extra: { status?: "PAID" | "REFUNDED" | "PENDING" } = {},
) {
  const order = await db.order.create({
    data: {
      stripeSessionId: `cs_test_${unique()}`,
      email: customer.email,
      userId: customer.id,
      total: scene.price,
      status: extra.status ?? "PAID",
      consentAt: new Date(),
      items: {
        create: {
          scene: scene.slug,
          package: "komplett",
          price: scene.price,
          links: {
            create: scene.files.map((file) => ({
              file: `${scene.slug}/${file}`,
              expiresAt: new Date(Date.now() - 1000),
            })),
          },
        },
      },
    },
    include: { items: true },
  });
  return { id: order.id, item: order.items[0].id };
}

async function signedIn(person: { email: string; password: string }) {
  const client = await request.newContext({
    baseURL,
    extraHTTPHeaders: {
      origin: baseURL,
      "cf-connecting-ip": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`,
    },
  });
  const response = await client.post("/api/auth/sign-in/email", {
    data: { email: person.email, password: person.password },
  });
  expect(response.status()).toBe(200);
  return client;
}

const ask = (client: APIRequestContext, item: string, file: string) =>
  client.post("/api/account/download", { data: { item, file } });

async function setup() {
  const [customer, scene] = [await createCustomer(), await createScene()];
  const order = await createOrder(customer, scene);
  return { customer, scene, order, client: await signedIn(customer) };
}

const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);

test.fixme("the owner downloads after the mail link has expired", async () => {
  const { scene, order, client } = await setup();
  const response = await ask(client, order.item, "desktop.mp4");
  expect(response.status()).toBe(200);
  const file = await readStorage(new URL((await response.json()).url));
  expect(await file.text()).toBe(`content of ${scene.slug}/desktop.mp4`);
  await expect
    .poll(() =>
      db.downloadEvent.count({ where: { orderId: order.id, result: "redirected" } }),
    )
    .toBe(1);
});

test.fixme("strangers, signed-out visitors and other origins are refused", async () => {
  const { order, client } = await setup();
  const stranger = await signedIn(await createCustomer());
  const foreign = await ask(stranger, order.item, "desktop.mp4");
  const unknown = await ask(stranger, `x${unique()}`, "desktop.mp4");
  expect(foreign.status()).toBe(404);
  expect(unknown.status()).toBe(404);
  expect(await foreign.text()).toBe(await unknown.text());
  expect((await ask(client, order.item, "../secret")).status()).toBe(404);

  const guest = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
  expect((await ask(guest, order.item, "desktop.mp4")).status()).toBe(401);
  const crossSite = await client.post("/api/account/download", {
    data: { item: order.item, file: "desktop.mp4" },
    headers: { origin: "https://evil.example" },
  });
  expect(crossSite.status()).toBe(403);
  expect((await client.get("/api/account/download")).status()).toBe(405);
});

test.fixme("a refunded order is refused", async () => {
  const { order, client } = await setup();
  await db.order.update({ where: { id: order.id }, data: { status: "REFUNDED" } });
  expect((await ask(client, order.item, "desktop.mp4")).status()).toBe(404);
});

test.fixme("a revoked order is refused until new links are made", async () => {
  const { customer, order, client } = await setup();
  const admin = await signedIn(await createAdmin());
  // All mail links have expired, there is still something to revoke.
  const revoked = await admin.post(`/api/admin/orders/${order.id}/revoke-links`, { data: {} });
  expect(revoked.status()).toBe(200);
  expect((await ask(client, order.item, "desktop.mp4")).status()).toBe(404);
  const renewed = await admin.post(`/api/admin/orders/${order.id}/renew-links`, { data: {} });
  expect(renewed.status()).toBe(200);
  expect((await ask(client, order.item, "desktop.mp4")).status()).toBe(200);
  expect(customer.email).toBeTruthy();
});

test.fixme("the limit of 50 downloads per file holds", async () => {
  const { scene, order, client } = await setup();
  const key = `account-download:${order.item}:${scene.slug}/desktop.mp4`;
  await db.rateLimit.create({
    data: { key, count: 49, expiresAt: new Date(Date.now() + 864e5) },
  });
  expect((await ask(client, order.item, "desktop.mp4")).status()).toBe(200);
  expect((await ask(client, order.item, "desktop.mp4")).status()).toBe(429);
  expect((await ask(client, order.item, "still.png")).status()).toBe(200);
  await db.rateLimit.update({ where: { key }, data: { expiresAt: new Date(0) } });
  expect((await ask(client, order.item, "desktop.mp4")).status()).toBe(200);
});

test.fixme("viewing the account counts nothing, clicking downloads", async ({ page }) => {
  const { customer, scene, order } = await setup();
  const links = () => db.downloadLink.count({ where: { orderItemId: order.item } });
  const before = await links();
  await signIn(page, customer);
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: scene.name })).toBeVisible();
  await expect(page.getByText(customer.email)).toBeVisible();
  await expect(page.getByRole("link", { name: "My wallpapers" })).toHaveAttribute("aria-current", "page");
  expect(await links()).toBe(before);
  expect(await db.rateLimit.count({ where: { key: { startsWith: `account-download:${order.item}` } } })).toBe(0);

  await page.route("**/*r2.cloudflarestorage.com/**", (route) =>
    route.fulfill({ body: "file", headers: { "content-disposition": 'attachment; filename="f.mp4"' } }),
  );
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Live wallpaper|desktop\.mp4/ }).first().click();
  await download;
});

test.fixme("orders show a short reference and the full number", async ({ page }) => {
  const { customer, order, scene } = await setup();
  await signIn(page, customer);
  await page.goto("/account/orders");
  const summary = page.getByText(`#${order.id.slice(-8).toUpperCase()}`);
  await expect(page.getByText(order.id)).toBeHidden();
  await summary.click();
  await expect(page.getByText(order.id)).toBeVisible();
  await expect(page.getByRole("main").getByText(scene.name).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Request new links" })).toBeVisible();
});

test.fixme("an empty account suggests scenes", async ({ page }) => {
  const customer = await createCustomer();
  await signIn(page, customer);
  await page.goto("/account");
  await expect(page.getByText("No wallpapers yet")).toBeVisible();
  await expect(page.locator(".shop-card").first()).toBeVisible();
});

test.fixme("the account fits a phone of 320px", async ({ page }) => {
  const { customer } = await setup();
  await page.setViewportSize({ width: 320, height: 700 });
  await signIn(page, customer);
  for (const path of ["/account", "/account/orders", "/account/settings"]) {
    await page.goto(path);
    for (const name of ["My wallpapers", "Orders", "Settings"])
      await expect(page.getByRole("navigation", { name: "Account" }).getByRole("link", { name })).toBeVisible();
    await noOverflow(page);
  }
  await page.getByRole("main").getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL((url) => url.pathname === "/");
});
