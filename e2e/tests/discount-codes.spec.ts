import type { Page } from "@playwright/test";
import { baseURL } from "../env.ts";
import { signInAsAdmin } from "../support/auth";
import {
  createAdmin,
  createScene,
  db,
  setShopSettings,
  unique,
} from "../support/database";
import { expect, test } from "../support/fixtures";
import {
  changeCode,
  failDiscounts,
  stripeDiscounts,
} from "../support/standins";

const newCode = (prefix: string) => `${prefix}-${unique()}`.toUpperCase();
const offer = (page: Page) => page.getByRole("complementary", { name: "Offer" });
const row = (page: Page, code: string) =>
  page.getByRole("listitem").filter({ hasText: code });
const stored = async (code: string) =>
  (await stripeDiscounts()).codes.filter((entry) => entry.code === code);

async function createCode(page: Page, code: string, percent = "50") {
  await page.getByLabel("Code", { exact: true }).fill(code.toLowerCase());
  await page.getByLabel("Percent off").fill(percent);
  await page.getByRole("button", { name: "Create code" }).click();
}

async function saveBanner(page: Page, code: string, text: string) {
  await page.getByLabel("Show the banner").check();
  await page.getByLabel("Banner text").fill(text);
  await page
    .getByLabel("Code of the banner")
    .selectOption({ label: `${code} · 50% off` });
  await page.getByRole("button", { name: "Save banner" }).click();
  await expect(page.getByText("Banner saved.")).toBeVisible();
}

test.afterEach(() => failDiscounts(0));

test("the admin creates, lists and deactivates codes", async ({ page }) => {
  const admin = await createAdmin();
  await signInAsAdmin(page, admin);
  await page
    .getByRole("navigation", { name: "Admin" })
    .getByRole("link", { name: "Discounts" })
    .click();
  await expect(
    page.getByText("Discount codes are off at checkout."),
  ).toBeVisible();

  const code = newCode("WELCOME");
  await page.getByLabel("Code", { exact: true }).fill(code.toLowerCase());
  await page.getByLabel("Percent off").fill("50");
  await page.getByLabel("Expires (optional)").fill("2030-06-30");
  await page.getByLabel("Maximum redemptions (optional)").fill("20");
  await page.getByRole("checkbox", { name: /First order only/ }).check();
  // A double click creates one code.
  await page.getByRole("button", { name: "Create code" }).dblclick();
  await expect(page.getByText(`Code ${code} created.`)).toBeVisible();
  await expect(row(page, code)).toContainText("50% off");
  await expect(row(page, code)).toContainText("Active");
  await expect(row(page, code)).toContainText(
    "0 / 20 redeemed · expires Jun 30, 2030 · first order only",
  );

  const [made, ...more] = await stored(code);
  expect(more).toEqual([]);
  expect(made).toMatchObject({
    max_redemptions: 20,
    expires_at: Date.parse("2030-06-30T21:59:59Z") / 1000,
    restrictions: { first_time_transaction: true },
  });
  const { coupons } = await stripeDiscounts();
  expect(
    coupons.find((coupon) => coupon.id === made.promotion.coupon),
  ).toMatchObject({ percent_off: 50, duration: "once" });

  // The same name again: refused, and no coupon is left behind.
  await createCode(page, code, "10");
  await expect(
    page.getByText("An active code with this name already exists."),
  ).toBeVisible();
  expect((await stripeDiscounts()).coupons).toHaveLength(coupons.length);

  await page.getByRole("button", { name: `Deactivate ${code}` }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Deactivate" })
    .click();
  await expect(row(page, code)).toContainText("Off");
  expect((await stored(code))[0].active).toBe(false);
  await page.getByRole("button", { name: `Activate ${code}` }).click();
  await expect(row(page, code)).toContainText("Active");

  // Expired codes cannot be switched on again.
  await changeCode(made.id, { expires_at: 1_700_000_000, active: false });
  await page.reload();
  await expect(row(page, code)).toContainText("Expired");
  await expect(row(page, code).getByRole("button")).toHaveCount(0);

  const actions = await db.auditLog.findMany({
    where: { actorEmail: admin.email, targetId: made.id },
    orderBy: { createdAt: "asc" },
  });
  expect(actions.map((entry) => entry.action)).toEqual([
    "discount.create",
    "discount.deactivate",
    "discount.activate",
  ]);
});

test("the banner follows the code and the shop", async ({ page }) => {
  const admin = await createAdmin();
  await signInAsAdmin(page, admin);
  await page.goto("/admin/discounts");
  const code = newCode("BANNER");
  await createCode(page, code);
  await expect(row(page, code)).toBeVisible();
  const text = `50% off your first order with ${code} <b>now</b>`;
  await saveBanner(page, code, text);

  // The switch is still off: nothing to advertise.
  await expect(
    page.getByText(/Not shown in the shop: The “Discount codes” setting/),
  ).toBeVisible();
  await page.goto("/");
  await expect(offer(page)).toHaveCount(0);

  await setShopSettings({ promotionCodes: true });
  await page.goto("/");
  await expect(offer(page)).toHaveText(text);
  const scene = await createScene();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`/product/${scene.slug}`);
  await expect(offer(page)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/admin/discounts");
  await expect(page.getByText("Shown in the shop.")).toBeVisible();
  await expect(offer(page)).toHaveCount(0);

  // Stripe is not asked for every page.
  const before = (await stripeDiscounts()).calls;
  for (const path of ["/", "/help", "/cart"]) {
    await page.goto(path);
    await expect(offer(page)).toBeVisible();
  }
  expect((await stripeDiscounts()).calls - before).toBeLessThanOrEqual(1);

  // Maintenance mode wins.
  await setShopSettings({ maintenanceMode: true });
  await page.goto("/");
  await expect(offer(page)).toHaveCount(0);
  await expect(page.getByText("The shop is under maintenance.")).toBeVisible();
  await setShopSettings({ maintenanceMode: false, checkoutEnabled: false });
  await page.goto("/");
  await expect(offer(page)).toHaveCount(0);
  await setShopSettings({ checkoutEnabled: true });

  // Deactivating takes it away at once, not after the cached minute.
  await page.goto("/admin/discounts");
  await page.getByRole("button", { name: `Deactivate ${code}` }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Deactivate" })
    .click();
  await expect(row(page, code)).toContainText("Off");
  await page.goto("/");
  await expect(offer(page)).toHaveCount(0);

  await page.goto("/admin/discounts");
  await page.getByRole("button", { name: `Activate ${code}` }).click();
  await expect(row(page, code)).toContainText("Active");
  await page.goto("/");
  await expect(offer(page)).toBeVisible();
  const entry = await db.auditLog.findFirstOrThrow({
    where: { action: "discount.banner", actorEmail: admin.email },
  });
  expect(entry.after).toMatchObject({ promoBanner: true, promoText: text });
});

test("a failing Stripe is explained to the admin and hides nothing else", async ({
  page,
}) => {
  await signInAsAdmin(page, await createAdmin());
  await page.goto("/admin/discounts");
  await failDiscounts(403);
  await createCode(page, newCode("DENIED"));
  await expect(page.getByText(/needs write access to Coupons/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/needs write access to Coupons/)).toBeVisible();
  await expect(page.getByText("rk_test_secret")).toHaveCount(0);

  // A code the shop has never asked about, while Stripe is down.
  await failDiscounts(500);
  await setShopSettings({
    promotionCodes: true,
    promoBanner: true,
    promoText: "Offer that nobody can confirm",
    promoCode: `promo_e2e${unique()}`,
  });
  expect((await page.goto("/"))?.status()).toBe(200);
  await expect(page.locator("footer")).toBeVisible();
  await expect(offer(page)).toHaveCount(0);
});

test("the discount actions need the admin and the shop origin", async ({
  page,
}) => {
  const calls = (await stripeDiscounts()).calls;
  const data = { code: "NOPE", percent: 10 };
  const guest = await page.request.post("/api/admin/discounts", {
    headers: { origin: baseURL },
    data,
  });
  expect(guest.status()).toBe(401);
  await signInAsAdmin(page, await createAdmin());
  const foreign = await page.request.post("/api/admin/discounts", {
    headers: { origin: "https://elsewhere.example" },
    data,
  });
  expect(foreign.status()).toBe(403);
  expect((await stripeDiscounts()).calls).toBe(calls);
});
