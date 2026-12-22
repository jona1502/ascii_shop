import { signInAsAdmin } from "../support/auth";
import { createAdmin, db, unique } from "../support/database";
import { expect, test } from "../support/fixtures";
import { labels } from "../support/labels";

test("the admin creates, publishes and archives a scene", async ({ page }) => {
  const id = unique();
  const scene = { slug: `admin_${id}`, name: `Admin scene ${id}` };
  const main = page.getByRole("main");
  const shopPage = async () =>
    (await page.goto(`/product/${scene.slug}`))?.status();
  const editPage = () => page.goto(`/admin/catalog/${scene.slug}`);

  await signInAsAdmin(page, await createAdmin());

  await page.goto("/admin/catalog");
  await main.getByRole("link", { name: labels.newScene }).click();
  await main.getByLabel(labels.slug, { exact: true }).fill(scene.slug);
  await main.getByLabel(labels.name, { exact: true }).fill(scene.name);
  await main.getByLabel(labels.price).fill("3.50");
  await main.getByRole("button", { name: labels.createScene }).click();
  await page.waitForURL(`**/admin/catalog/${scene.slug}`);

  // The browser uploads straight to storage, the server then checks it there.
  await main.getByLabel(labels.upload).setInputFiles({
    name: "still.png",
    mimeType: "image/png",
    buffer: Buffer.from("not really a picture"),
  });
  await expect(main.getByText(labels.uploaded, { exact: true })).toBeVisible();
  await expect(main.getByText("In storage")).toBeVisible();

  // A draft is not in the shop.
  expect(await shopPage()).toBe(404);

  await editPage();
  await main
    .getByLabel(labels.status, { exact: true })
    .selectOption({ label: labels.live });
  await main.getByRole("button", { name: labels.saveChanges }).click();
  await expect(main.getByText(labels.saved)).toBeVisible();
  expect(await shopPage()).toBe(200);
  await expect(page.getByRole("heading", { name: scene.name })).toBeVisible();
  await expect(main.getByText("€3.50")).toBeVisible();
  await expect(
    main.getByRole("button", { name: labels.addToCart }),
  ).toBeEnabled();

  await editPage();
  await main.getByRole("button", { name: labels.archiveScene }).click();
  await expect(
    main.getByRole("button", { name: labels.archived }),
  ).toBeDisabled();
  expect(await shopPage()).toBe(404);

  const stored = await db.product.findUniqueOrThrow({
    where: { slug: scene.slug },
    include: { files: true },
  });
  expect(stored).toMatchObject({ status: "ARCHIVED", price: 350 });
  expect(stored.files.map(({ key }) => key)).toEqual(["still.png"]);
});
