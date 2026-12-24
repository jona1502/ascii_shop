// Feedback stands next to what caused it and stays, no pop-ups in a corner.
import type { Locator } from "@playwright/test";
import { confirmByMail, signIn, signUp } from "../support/auth";
import { createScene, newCustomer } from "../support/database";
import { expect, test } from "../support/fixtures";
import { labels } from "../support/labels";

const box = async (locator: Locator) => (await locator.boundingBox())!;

test.fixme("sign in: errors and notices share the place below the button", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/sign-in?password=1");
  const main = page.getByRole("main");
  const button = main.getByRole("button", { name: labels.signIn });
  const forgot = main.getByRole("link", { name: "Forgot password?" });
  const notice = main
    .getByRole("status")
    .filter({ hasText: "Your new password has been saved." });
  await page.clock.runFor(200);
  await expect(notice).toBeVisible();
  // Longer than any pop-up used to stay.
  await page.clock.fastForward(60_000);
  await expect(notice).toBeVisible();

  const between = async (message: Locator) => {
    const y = (await box(message)).y;
    expect(y).toBeGreaterThan((await box(button)).y);
    expect(y).toBeLessThan((await box(forgot)).y);
  };
  await between(notice);

  await main.getByLabel(labels.email).fill("nobody@example.test");
  await main
    .getByLabel(labels.password, { exact: true })
    .fill("invented-wrong-1");
  await button.click();
  const error = main.getByRole("alert");
  await expect(error).toContainText("Sign-in failed.");
  await expect(notice).toBeHidden();
  await between(error);
});

test.fixme("account settings and cart keep their message in place", async ({
  page,
}) => {
  const scene = await createScene();
  const person = newCustomer();
  await signUp(page, person);
  await confirmByMail(page, person);
  await signIn(page, person);

  await page.clock.install();
  await page.goto("/account/settings");
  const main = page.getByRole("main");
  const save = main.getByRole("button", { name: "Save name" });
  await save.click();
  const saved = main
    .getByRole("status")
    .filter({ hasText: "Your name has been saved." });
  await expect(saved).toBeVisible();
  await page.clock.fastForward(60_000);
  await expect(saved).toBeVisible();
  expect((await box(saved)).y - (await box(save)).y).toBeLessThan(100);

  await page.goto(`/product/${scene.slug}`);
  const add = page.getByRole("button", { name: labels.addToCart });
  await add.click();
  const added = page
    .getByRole("status")
    .filter({ hasText: labels.addedToCart });
  await expect(added).toBeVisible();
  await page.clock.fastForward(60_000);
  await expect(added).toBeVisible();
  await expect(added).toHaveCSS("position", "static");
});
