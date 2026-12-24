// Showing and hiding what is typed into a password field.
import type { Locator, Page } from "@playwright/test";
import { confirmByMail, signIn, signUp } from "../support/auth";
import { newCustomer } from "../support/database";
import { expect, test } from "../support/fixtures";
import { labels } from "../support/labels";

const typed = "invented-secret-42";

const field = (scope: Locator, label: string) =>
  scope.getByLabel(label, { exact: true });

/** The toggle that controls this very field. */
async function toggleOf(scope: Locator, input: Locator) {
  const id = await input.getAttribute("id");
  return scope.locator(`button[aria-controls="${id}"]`);
}

/** Holds the requests of one endpoint until the returned function is called. */
async function hold(page: Page, path: string) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**${path}`, async (route) => {
    await held;
    await route.fallback();
  });
  return release;
}

/** Every request the page sends to the auth endpoints. */
function authPosts(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/api/auth/"))
      sent.push(request.url());
  });
  return sent;
}

for (const { path, endpoint, autocomplete, button } of [
  {
    path: "/sign-in",
    endpoint: "/api/auth/sign-in/email",
    autocomplete: "current-password",
    button: labels.signIn,
  },
  {
    path: "/sign-up",
    endpoint: "/api/auth/sign-up/email",
    autocomplete: "new-password",
    button: labels.signUp,
  },
])
  test.fixme(`show and hide the password on ${path}`, async ({ page }) => {
    const sent = authPosts(page);
    const person = newCustomer();
    await page.goto(path);
    const form = page.getByRole("main");
    if (path === "/sign-up") await field(form, labels.name).fill(person.name);
    await field(form, labels.email).fill(person.email);
    const password = field(form, labels.password);
    await password.fill(typed);
    await expect(password).toHaveAttribute("type", "password");
    const toggle = await toggleOf(form, password);
    await expect(toggle).toHaveAccessibleName(labels.showPassword);
    await expect(toggle).toHaveAttribute("type", "button");
    await expect(toggle).not.toHaveAttribute("aria-pressed");
    const size = await toggle.boundingBox();
    expect(Math.min(size!.width, size!.height)).toBeGreaterThanOrEqual(44);

    // With the mouse the cursor stays where it was.
    await password.focus();
    await password.evaluate((input: HTMLInputElement) =>
      input.setSelectionRange(3, 3),
    );
    await toggle.click();
    await expect(password).toHaveAttribute("type", "text");
    await expect(password).toHaveValue(typed);
    await expect(password).toBeFocused();
    expect(
      await password.evaluate((input: HTMLInputElement) => input.selectionStart),
    ).toBe(3);
    await expect(toggle).toHaveAccessibleName(labels.hidePassword);
    await expect(password).toHaveAttribute("autocomplete", autocomplete);
    await expect(password).toHaveAttribute("name", "password");

    // And with the keyboard, from the field to the button.
    await password.press("Tab");
    await expect(toggle).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(password).toHaveAttribute("type", "password");
    await page.keyboard.press("Space");
    await expect(password).toHaveAttribute("type", "text");
    await expect(toggle).toBeFocused();
    await expect(password).toHaveValue(typed);
    expect(sent, "the toggle must not submit the form").toEqual([]);

    const release = await hold(page, endpoint);
    await form.getByRole("button", { name: button, exact: true }).click();
    await expect(password).toHaveAttribute("type", "password");
    release();
    await expect.poll(() => sent.length).toBe(1);
  });

test.fixme("password reset has the toggle, also at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/forgot-password?token=invented");
  const form = page.getByRole("main");
  const password = field(form, "New password");
  await password.fill(typed.repeat(4));
  const toggle = await toggleOf(form, password);
  await toggle.click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveAttribute("minlength", "8");

  // The text ends where the button starts, and nothing sticks out.
  const room = await password.evaluate((input) =>
    parseFloat(getComputedStyle(input).paddingRight),
  );
  expect(room).toBeGreaterThanOrEqual((await toggle.boundingBox())!.width);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test.fixme("account settings: one toggle per field, cleared although shown", async ({
  page,
}) => {
  const person = newCustomer();
  await signUp(page, person);
  await confirmByMail(page, person);
  await signIn(page, person);
  await page.goto("/account/settings");
  const main = page.getByRole("main");
  await expect(
    main.getByRole("button", { name: labels.showPassword }),
  ).toHaveCount(3);

  const current = field(main, "Current password").first();
  const next = field(main, "New password");
  await current.fill(person.password);
  await next.fill(typed);
  await (await toggleOf(main, next)).click();
  await expect(next).toHaveAttribute("type", "text");
  await expect(current).toHaveAttribute("type", "password");

  // Shown again while the request runs: the field still has to be emptied.
  const release = await hold(page, "/api/auth/change-password");
  await main.getByRole("button", { name: "Save password" }).click();
  await expect(next).toHaveAttribute("type", "password");
  await (await toggleOf(main, next)).click();
  await expect(next).toHaveAttribute("type", "text");
  release();
  await expect(page.getByText("Your password has been saved.")).toBeVisible();
  await expect(next).toHaveValue("");
  await expect(current).toHaveValue("");
});
