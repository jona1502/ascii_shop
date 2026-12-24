// The code step has to look like the next page, not like more of the form.
import { signUp } from "../support/auth";
import { newCustomer } from "../support/database";
import { expect, test } from "../support/fixtures";
import { labels } from "../support/labels";

test.fixme("the code step has a title of its own", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const person = { ...newCustomer(), email: `a${Date.now()}@example.test` };
  await signUp(page, person);
  const main = page.getByRole("main");
  const title = main.getByRole("heading", { level: 1 });
  await expect(title).toHaveCount(1);
  await expect(title).toHaveText(labels.codeHeading);
  await expect(title).toBeFocused();
  await expect(main.getByText("Create an account")).toBeHidden();

  // An address that fits on a line is not broken.
  const address = main.getByText(person.email, { exact: true });
  expect((await address.boundingBox())!.height).toBeLessThan(30);

  await page.getByRole("button", { name: labels.otherAddress }).click();
  await expect(title).toHaveText("Sign up");

  await page.goto("/sign-in");
  await main.getByLabel(labels.email).fill(person.email);
  await main
    .getByLabel(labels.password, { exact: true })
    .fill(person.password);
  await main.getByRole("button", { name: labels.signIn }).click();
  await expect(title).toHaveText(labels.codeHeading);
  await expect(main.getByText("Welcome back.")).toBeHidden();
});
