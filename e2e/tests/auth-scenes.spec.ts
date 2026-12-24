// The shop's own scenes beside the forms of sign-in and sign-up.
import type { Page } from "@playwright/test";
import { signUp } from "../support/auth";
import { db, newCustomer } from "../support/database";
import { expect, test } from "../support/fixtures";

// The previews are not in git. A pixel stands for every picture, and a video
// never arrives, which leaves the element in the page to be looked at.
const pixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function servePreviews(page: Page) {
  const asked: string[] = [];
  await page.route("**/previews/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    asked.push(path);
    if (!path.endsWith(".mp4"))
      await route.fulfill({ contentType: "image/png", body: pixel });
  });
  return asked;
}

const art = (page: Page) => page.getByTestId("auth-art");
const sceneLink = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });
const city = (page: Page) => page.getByText("night_city.txt");

for (const { path, slug, name } of [
  { path: "/sign-in", slug: "aurora", name: "Northern Lights" },
  { path: "/forgot-password", slug: "aurora", name: "Northern Lights" },
  { path: "/sign-up", slug: "sakura", name: "Sakura" },
])
  test(`${path} shows ${name}`, async ({ page }) => {
    const asked = await servePreviews(page);
    await page.goto(path);
    await expect(sceneLink(page, name)).toHaveAttribute(
      "href",
      `/product/${slug}`,
    );
    // Reachable: nothing above the link hides it from screen readers.
    await expect(
      page.locator('[aria-hidden="true"] a[href^="/product/"]'),
    ).toHaveCount(0);
    await expect(city(page)).toHaveCount(0);
    await expect(art(page).locator("video")).toHaveCount(1);
    expect(asked.length).toBeGreaterThan(0);
    for (const file of asked) expect(file).toContain(`/previews/${slug}/`);
    expect(asked.some((file) => file.includes("quadrat"))).toBe(true);
  });

// The square one is nearly the shape of the picture there, and sharp enough.
test("a phone shows the square preview too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const asked = await servePreviews(page);
  await page.goto("/sign-in");
  await expect(art(page).locator("video")).toHaveCount(1);
  expect(asked.length).toBeGreaterThan(0);
  for (const file of asked) expect(file).toContain("quadrat");
  await expect(sceneLink(page, "Northern Lights")).toBeVisible();
});

// The mark takes the lowest 5% of the square file, so more than that has to be
// cut off, whether the box is taller or wider than the picture.
test("the watermark stays out of view on large screens", async ({ page }) => {
  await servePreviews(page);
  for (const [width, height] of [[1024, 768], [1440, 900], [1920, 1080], [2560, 1080]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/sign-in");
    const box = (await art(page).boundingBox())!;
    const picture = (await art(page).locator(".shop-preview").boundingBox())!;
    const side = Math.max(picture.width, picture.height);
    const bottom = picture.y + picture.height / 2 + side / 2;
    expect(bottom - (box.y + box.height)).toBeGreaterThan(0.06 * side);
  }
});

test("the pause switch and reduced motion stop the video", async ({ page }) => {
  await servePreviews(page);
  await page.goto("/sign-in");
  const video = art(page).locator("video");
  await expect(video).toHaveCount(1);
  await page.getByRole("button", { name: "Pause animations" }).click();
  await expect(video).toHaveCount(0);
  await page.getByRole("button", { name: "Pause animations" }).click();
  await expect(video).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(video).toHaveCount(0);
});

test("the code step keeps the scene of its page", async ({ page }) => {
  await servePreviews(page);
  await signUp(page, newCustomer());
  await expect(sceneLink(page, "Sakura")).toBeVisible();
});

test("files that do not load leave the city", async ({ page }) => {
  await page.route("**/previews/**", (route) => route.fulfill({ status: 404 }));
  await page.goto("/sign-in");
  await expect(city(page)).toBeVisible();
  await expect(sceneLink(page, "Northern Lights")).toHaveCount(0);
});

test("a scene that is not live leaves the city", async ({ page }) => {
  await servePreviews(page);
  const where = { slug: "sakura" };
  const { status } = await db.product.findUniqueOrThrow({ where });
  await db.product.update({ where, data: { status: "DRAFT" } });
  try {
    await page.goto("/sign-up");
    await expect(city(page)).toBeVisible();
    await expect(sceneLink(page, "Sakura")).toHaveCount(0);
  } finally {
    await db.product.update({ where, data: { status } });
  }
});
