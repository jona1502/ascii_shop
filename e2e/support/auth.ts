// Signing up and in. A second step of the sign-in belongs in this file only.
import { expect, type Page } from "@playwright/test";
import { labels, twoFactorLabels } from "./labels";
import { linksIn, waitForMail } from "./standins";
import { totp } from "./totp";

type Person = { name: string; email: string; password: string };

export async function signUp(page: Page, person: Person) {
  await page.goto("/sign-up");
  const form = page.getByRole("main");
  await form.getByLabel(labels.name).fill(person.name);
  await form.getByLabel(labels.email).fill(person.email);
  await form.getByLabel(labels.password, { exact: true }).fill(person.password);
  await form.getByRole("button", { name: labels.signUp }).click();
  await expect(page.getByText(labels.confirmationPending)).toBeVisible();
}

export async function confirmByMail(page: Page, person: Person) {
  const mail = await waitForMail(person.email, labels.confirmSubject);
  const [link] = linksIn(mail);
  await page.goto(link);
  await expect(page.getByText(labels.confirmed)).toBeVisible();
}

async function submitSignIn(page: Page, person: Person) {
  const form = page.getByRole("main");
  await form.getByLabel(labels.email).fill(person.email);
  await form.getByLabel(labels.password, { exact: true }).fill(person.password);
  await form.getByRole("button", { name: labels.signIn }).click();
}

export async function signIn(page: Page, person: Person) {
  await page.goto("/sign-in");
  await submitSignIn(page, person);
  await page.waitForURL((url) => url.pathname !== "/sign-in");
}

/** Ends on the admin start page, with or without a second factor in between. */
export async function signInAsAdmin(page: Page, admin: Person) {
  await page.goto("/sign-in?next=/admin");
  await submitSignIn(page, admin);
  await page.waitForURL((url) => ["/admin", "/two-factor"].includes(url.pathname));
  if (new URL(page.url()).pathname === "/two-factor")
    await setUpSecondFactor(page, admin);
  await page.waitForURL((url) => url.pathname === "/admin");
}

// The admin of a test is new, so the first sign-in always starts with the setup.
async function setUpSecondFactor(page: Page, admin: Person) {
  const form = page.getByRole("main");
  await form.getByLabel(labels.password, { exact: true }).fill(admin.password);
  await form.getByRole("button", { name: twoFactorLabels.start }).click();
  const key = await form
    .getByText(twoFactorLabels.keyHint)
    .locator("xpath=following-sibling::p[1]")
    .innerText();
  await form.getByLabel(twoFactorLabels.code).fill(totp(key));
  await form.getByRole("button", { name: twoFactorLabels.confirm }).click();
  await form.getByLabel(twoFactorLabels.saved).check();
  await form.getByRole("button", { name: twoFactorLabels.continue }).click();
}
