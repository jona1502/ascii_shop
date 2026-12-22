// Steps of the purchase that several tests share.
import { expect, type Page } from "@playwright/test";
import { labels } from "./labels";

export const cartLink = (page: Page, count: number) =>
  page.getByRole("link", { name: labels.cartLink(count), exact: true });

/** Adds the scene on its product page; `count` is the cart size afterwards. */
export async function addToCart(page: Page, slug: string, count = 1) {
  await page.goto(`/product/${slug}`);
  await page.getByRole("button", { name: labels.addToCart }).click();
  await expect(page.getByText(labels.addedToCart)).toBeVisible();
  await expect(cartLink(page, count)).toBeVisible();
}

export async function openCart(page: Page, count: number) {
  await cartLink(page, count).click();
  await expect(
    page.getByRole("heading", { name: labels.cartHeading, level: 1 }),
  ).toBeVisible();
}
