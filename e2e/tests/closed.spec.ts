import { baseURL } from "../env.ts";
import { createScene, openShop, setShopSettings } from "../support/database";
import { expect, test } from "../support/fixtures";
import { labels } from "../support/labels";
import { addToCart } from "../support/shop";
import { checkoutRequests } from "../support/standins";

const closed = [
  {
    title: "maintenance mode",
    settings: { maintenanceMode: true },
    banner: true,
  },
  {
    title: "the checkout stop",
    settings: { checkoutEnabled: false },
    banner: false,
  },
];

for (const { title, settings, banner } of closed) {
  test(`${title} blocks the checkout`, async ({ page }) => {
    const scene = await createScene();
    await addToCart(page, scene.slug);
    await setShopSettings(settings);

    await page.goto("/cart");
    const checkout = page.getByRole("button", { name: labels.checkout });
    const consent = page.getByRole("checkbox", { name: labels.consent });
    await consent.check();
    await expect(page.getByText(labels.checkoutPaused)).toBeVisible();
    await expect(checkout).toBeDisabled();
    await expect(page.getByText(labels.maintenanceBanner)).toBeVisible({
      visible: banner,
    });

    // The server refuses too, whatever the browser shows.
    const response = await page.request.post("/api/checkout", {
      headers: { origin: baseURL },
      data: { consent: true },
    });
    expect(response.status()).toBe(503);
    expect(await checkoutRequests(scene.slug)).toHaveLength(0);

    await page.goto(`/product/${scene.slug}`);
    await expect(
      page.getByRole("button", { name: labels.addToCart }),
    ).toBeDisabled();

    // Open again, so it really was the setting that blocked.
    await openShop();
    await page.goto("/cart");
    await consent.check();
    await expect(checkout).toBeEnabled();
  });
}
