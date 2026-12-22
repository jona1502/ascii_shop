// Signing up and in. A second step of the sign-in belongs in this file only.
import { expect, type Page } from "@playwright/test";
import { labels } from "./labels";
import { linksIn, waitForMail } from "./standins";

type Person = { name: string; email: string; password: string };

export async function signUp(page: Page, person: Person) {
  await page.goto("/sign-up");
  const form = page.getByRole("main");
  await form.getByLabel(labels.name).fill(person.name);
  await form.getByLabel(labels.email).fill(person.email);
  await form.getByLabel(labels.password).fill(person.password);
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
  await form.getByLabel(labels.password).fill(person.password);
  await form.getByRole("button", { name: labels.signIn }).click();
}

export async function signIn(page: Page, person: Person) {
  await page.goto("/sign-in");
  await submitSignIn(page, person);
  await page.waitForURL((url) => url.pathname !== "/sign-in");
}
