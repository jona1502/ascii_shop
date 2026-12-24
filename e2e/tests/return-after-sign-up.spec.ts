// The cart sends people to sign in. Whoever signs up instead has to come back.
import { confirmByCode } from "../support/auth";
import { newCustomer } from "../support/database";
import { expect, test } from "../support/fixtures";
import { labels } from "../support/labels";

test.fixme("switching to sign up keeps the way back to the cart", async ({ page }) => {
  const person = newCustomer();
  await page.goto("/sign-in?next=/cart");
  const main = page.getByRole("main");
  await main.getByRole("link", { name: labels.signUp, exact: true }).click();
  await expect(page).toHaveURL(/\/sign-up\?next=%2Fcart$/);

  await main.getByLabel(labels.name).fill(person.name);
  await main.getByLabel(labels.email).fill(person.email);
  await main
    .getByLabel(labels.password, { exact: true })
    .fill(person.password);
  await main.getByRole("button", { name: labels.signUp }).click();
  await expect(
    main.getByRole("link", { name: labels.signIn, exact: true }),
  ).toHaveAttribute("href", "/sign-in?next=%2Fcart");
  await confirmByCode(page, person);
  await expect(page).toHaveURL(/\/cart$/);
});

test.fixme("sign up ignores a way back that leaves the shop", async ({ page }) => {
  const person = newCustomer();
  await page.goto("/sign-up?next=https://example.com/away");
  const main = page.getByRole("main");
  await main.getByLabel(labels.name).fill(person.name);
  await main.getByLabel(labels.email).fill(person.email);
  await main
    .getByLabel(labels.password, { exact: true })
    .fill(person.password);
  await main.getByRole("button", { name: labels.signUp }).click();
  await confirmByCode(page, person);
  await expect(page).toHaveURL(/\/account$/);
});
