// On a phone: the picture on top, the form directly below it and in reach.
import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures";
import { labels } from "../support/labels";

const art = async (page: Page) =>
  (await page.getByTestId("auth-art").boundingBox())!;

const submit = (page: Page, name: string) =>
  page.getByRole("main").getByRole("button", { name, exact: true });

const width = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth);

for (const { path, button, share } of [
  { path: "/sign-in", button: labels.signIn, share: 0.35 },
  { path: "/forgot-password", button: "Request link", share: 0.35 },
  // Three fields: the picture gives way so that the button stays in view.
  { path: "/sign-up", button: labels.signUp, share: 0.25 },
])
  test(`${path} on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    const picture = await art(page);
    expect(picture.height).toBeGreaterThanOrEqual(share * 844);
    expect(picture.height).toBeLessThanOrEqual(0.45 * 844);
    // Directly below, no empty gap.
    const title = await page.getByRole("main").getByText(/^> /).boundingBox();
    expect(title!.y - (picture.y + picture.height)).toBeLessThan(40);
    await expect(submit(page, button)).toBeInViewport({ ratio: 1 });
  });

// 390 x 664 is what the bars of Safari leave of an iPhone.
test("the picture stays recognisable below browser bars", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  for (const path of ["/sign-in", "/sign-up"]) {
    await page.goto(path);
    expect((await art(page)).height).toBeGreaterThanOrEqual(0.27 * 664);
  }
});

test("low and narrow screens keep the picture short", async ({ page }) => {
  for (const [path, button] of [
    ["/sign-in", labels.signIn],
    ["/sign-up", labels.signUp],
  ]) {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(path);
    expect((await art(page)).height).toBeLessThanOrEqual(0.3 * 568);
    expect(await width(page)).toBeLessThanOrEqual(320);

    await page.setViewportSize({ width: 844, height: 390 });
    expect((await art(page)).height).toBeLessThanOrEqual(72);
    // Nothing is cut off: the button can be scrolled to.
    await submit(page, button).scrollIntoViewIfNeeded();
    await expect(submit(page, button)).toBeInViewport({ ratio: 1 });
  }
});

// The city draws at least 24 rows: a low picture shows its street, not all of
// them squeezed together.
test("the city keeps its letters in a low picture", async ({ page }) => {
  await page.route("**/previews/**", (route) => route.fulfill({ status: 404 }));
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/sign-in");
  const canvas = await page.getByTestId("auth-art").locator("canvas").boundingBox();
  const picture = await art(page);
  expect(canvas!.height).toBeGreaterThanOrEqual(288);
  // Anchored at the bottom, above the 1px border.
  expect(picture.y + picture.height - (canvas!.y + canvas!.height)).toBeLessThanOrEqual(1);
});

test("from 1024px the picture keeps its own half", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/sign-in");
  const picture = await art(page);
  expect(picture.height).toBeGreaterThan(800);
  expect(picture.x).toBeGreaterThan(600);
});
