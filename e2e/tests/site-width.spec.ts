// The content takes 80% of a desktop window and all but 16px of a phone.
import type { Page } from "@playwright/test";
import { signIn, signInAsAdmin } from "../support/auth";
import { createCustomer } from "../support/custom";
import { createAdmin, createScene, setShopSettings } from "../support/database";
import { expect, test } from "../support/fixtures";

/** Left and right edge of the header, the footer and the content of a page. */
async function edges(page: Page, path: string) {
  await page.goto(path);
  const boxes = [
    page.getByRole("navigation", { name: "Main navigation" }),
    page.locator("footer > div"),
    page.locator("#content .wrap").first(),
  ];
  const found = [];
  for (const box of boxes) {
    await expect(box).toBeVisible();
    const { x, width } = (await box.boundingBox())!;
    found.push([Math.round(x), Math.round(width)]);
  }
  return found;
}

async function expectColumn(
  page: Page,
  paths: string[],
  width: number,
  share: number,
) {
  await page.setViewportSize({ width, height: 900 });
  const column = Math.round(width * share);
  const expected = [Math.round((width - column) / 2), column];
  for (const path of paths) {
    expect(await edges(page, path), path).toEqual([expected, expected, expected]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `${path} overflows`).toBeLessThanOrEqual(0);
  }
}

async function expectWidths(page: Page, paths: string[]) {
  await expectColumn(page, paths, 1440, 0.8);
  // 16px on each side.
  await expectColumn(page, paths, 390, 358 / 390);
}

test.fixme("the shop takes 80% of a desktop window", async ({ page }) => {
  const scene = await createScene();
  await setShopSettings({ customOrders: true });
  await expectWidths(page, [
    "/",
    "/category/nature",
    `/product/${scene.slug}`,
    "/cart",
    "/custom",
    "/imprint",
  ]);
});

test.fixme("the account takes 80% of a desktop window", async ({ page }) => {
  await signIn(page, await createCustomer());
  await expectWidths(page, ["/account/orders", "/account/settings"]);
});

test.fixme("the admin takes 80% of a desktop window", async ({ page }) => {
  await signInAsAdmin(page, await createAdmin());
  await expectWidths(page, ["/admin", "/admin/orders", "/admin/custom"]);
});

test.fixme("the content never gets narrower as the window grows", async ({ page }) => {
  let last = 0;
  for (const width of [640, 768, 1024, 1056, 1280, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    const [[, column]] = await edges(page, "/cart");
    expect(column, `at ${width}px`).toBeGreaterThanOrEqual(last);
    expect(column, `at ${width}px`).toBeGreaterThanOrEqual(
      Math.min(width - 32, 1024),
    );
    last = column;
  }
});

test.fixme("the sign-in form stays inside the content column", async ({ page }) => {
  for (const width of [1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/sign-in");
    const header = (await page
      .getByRole("navigation", { name: "Main navigation" })
      .boundingBox())!;
    const field = (await page.getByRole("main").getByLabel("Email").boundingBox())!;
    expect(field.x, `at ${width}px`).toBeGreaterThanOrEqual(header.x - 1);
    expect(field.width, `at ${width}px`).toBeGreaterThanOrEqual(360);
  }
});
