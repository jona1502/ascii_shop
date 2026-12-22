import Stripe from "stripe";
import { webhookSecret } from "../env.ts";
import { createAdmin, createScene, db, setShopSettings, unique } from "../support/database";
import { signInAsAdmin } from "../support/auth";
import { expect, test } from "../support/fixtures";
import { labels } from "../support/labels";
import { cartLink, openCart } from "../support/shop";
import { checkoutRequests } from "../support/standins";

const setCounting = (on: boolean) =>
  db.setting.upsert({
    where: { key: "campaignPurchases" },
    create: { key: "campaignPurchases", value: on },
    update: { value: on },
  });

const purchases = async () =>
  (
    await db.campaignPurchase.aggregate({
      where: { channel: "tiktok" },
      _sum: { count: true },
    })
  )._sum.count ?? 0;

test.afterEach(async () => {
  await setCounting(false);
});

test("a campaign link is counted for visits and purchases", async ({
  page,
  request,
  browser,
}) => {
  await setShopSettings({ checkoutEnabled: true });
  await setCounting(true);
  const scene = await createScene();
  // The server counts neither headless browsers nor bots.
  await page.context().setExtraHTTPHeaders({
    "user-agent": `Mozilla/5.0 (X11; Linux x86_64) Test/${unique()}`,
  });

  const viewed = page.waitForResponse("**/api/page-view");
  await page.goto(`/product/${scene.slug}?from=tiktok&fbclid=secret`);
  await viewed;
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    new RegExp(`/product/${scene.slug}$`),
  );
  await expect
    .poll(async () =>
      (await db.pageView.findMany({ where: { productSlug: scene.slug } })).map(
        ({ path, channel }) => [path, channel],
      ),
    )
    .toEqual([[`/product/${scene.slug}`, "tiktok"]]);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);

  // Client-side navigation to the cart keeps the name in memory.
  await page.getByRole("button", { name: labels.addToCart }).click();
  await expect(cartLink(page, 1)).toBeVisible();
  await openCart(page, 1);
  await page.getByRole("checkbox", { name: labels.consent }).check();
  await page.getByRole("button", { name: labels.checkout }).click();
  await expect(page.getByRole("heading", { name: "Checkout stand-in" })).toBeVisible();

  const [session] = await checkoutRequests(scene.slug);
  expect(session.params["metadata[channel]"]).toBe("tiktok");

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
        amount_total: scene.price,
        payment_intent: `pi_${unique()}`,
        customer_details: {
          email: `campaign-${unique()}@example.test`,
          address: { country: "DE" },
        },
        metadata,
      },
    },
  });
  const before = await purchases();
  // Stripe repeats events: the purchase must count once.
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await request.post("/api/webhooks/stripe", {
      headers: {
        "content-type": "application/json",
        "stripe-signature": Stripe.webhooks.generateTestHeaderString({
          payload,
          secret: webhookSecret,
        }),
      },
      data: payload,
    });
    expect(response.ok()).toBe(true);
  }
  expect(await purchases()).toBe(before + 1);

  const admin = await createAdmin();
  const context = await browser.newContext();
  const adminPage = await context.newPage();
  await signInAsAdmin(adminPage, admin);
  await adminPage.goto("/admin/traffic");
  await expect(
    adminPage.getByRole("region", { name: "Totals per channel" }).getByRole("row", { name: /TikTok/ }),
  ).toBeVisible();
  await expect(
    adminPage.getByRole("region", { name: "Product visitors per channel" }).getByRole("link", { name: scene.name }),
  ).toBeVisible();
  await context.close();
});

test("purchases are not passed on while counting is off", async ({ page }) => {
  await setShopSettings({ checkoutEnabled: true });
  await setCounting(false);
  const scene = await createScene();

  await page.goto(`/product/${scene.slug}?from=tiktok`);
  await page.getByRole("button", { name: labels.addToCart }).click();
  await expect(cartLink(page, 1)).toBeVisible();
  await openCart(page, 1);
  await page.getByRole("checkbox", { name: labels.consent }).check();
  await page.getByRole("button", { name: labels.checkout }).click();
  await expect(page.getByRole("heading", { name: "Checkout stand-in" })).toBeVisible();

  const [session] = await checkoutRequests(scene.slug);
  expect(session.params["metadata[channel]"]).toBeUndefined();
});
