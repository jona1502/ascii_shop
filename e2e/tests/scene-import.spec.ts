import type { Page } from "@playwright/test";
import { signInAsAdmin } from "../support/auth";
import { createAdmin, db, unique } from "../support/database";
import { expect, test } from "../support/fixtures";
import { storeObject } from "../support/standins";

type File = { name: string; size: number };

/** What the upload command leaves in the bucket: the files, then the description. */
async function upload(change: { price?: number } = {}) {
  const slug = `import_${unique()}`;
  const contents = [`video of ${slug}`, `still of ${slug}, a bit longer`];
  const files: File[] = [
    { name: `${slug}-1920x1080.mp4`, size: contents[0].length },
    { name: `${slug}-still.png`, size: contents[1].length },
  ];
  const description = {
    version: 1,
    slug,
    name: `Imported ${slug}`,
    description: "Made by a browser test.",
    category: "nature",
    price: 450,
    files,
    ...change,
  };
  const store = async (names: string[] = files.map(({ name }) => name)) => {
    for (const [index, { name }] of files.entries())
      if (names.includes(name))
        await storeObject(
          `${slug}/${name}`,
          contents[index],
          name.endsWith(".mp4") ? "video/mp4" : "image/png",
        );
  };
  const describe = () =>
    storeObject(
      `new-scenes/${slug}.json`,
      JSON.stringify(description),
      "application/json",
    );
  return { slug, name: description.name, files, store, describe };
}

const entry = (page: Page, slug: string) =>
  page
    .getByRole("region", { name: "New scenes in storage" })
    .getByRole("listitem")
    .filter({ hasText: slug });

test("the admin turns an uploaded scene into a draft", async ({ page }) => {
  const scene = await upload();
  await scene.store();
  await scene.describe();
  await signInAsAdmin(page, await createAdmin());

  await page.goto("/admin/catalog");
  const item = entry(page, scene.slug);
  await expect(item).toContainText(scene.name);
  await expect(item).toContainText("Nature");
  await expect(item).toContainText("€4.50");
  await expect(item).toContainText("2 files");
  await item.getByRole("button", { name: "Create draft" }).click();
  await page.waitForURL(`**/admin/catalog/${scene.slug}`);

  const stored = await db.product.findUniqueOrThrow({
    where: { slug: scene.slug },
    include: { files: { orderBy: { sortOrder: "asc" } } },
  });
  expect(stored).toMatchObject({
    status: "DRAFT",
    featured: false,
    price: 450,
    name: scene.name,
  });
  expect(stored.files.map(({ key }) => key)).toEqual(
    scene.files.map(({ name }) => name),
  );
  expect(
    await db.auditLog.count({
      where: { action: "catalog.scene.create", targetId: scene.slug },
    }),
  ).toBe(1);
  expect((await page.goto(`/product/${scene.slug}`))?.status()).toBe(404);

  await page.goto("/admin/catalog");
  await expect(
    page.getByRole("main").getByRole("link", { name: scene.name }),
  ).toBeVisible();
  await expect(entry(page, scene.slug)).toHaveCount(0);
});

test("a missing or different file creates nothing", async ({ page }) => {
  const scene = await upload();
  await scene.store([scene.files[0].name]);
  await scene.describe();
  await signInAsAdmin(page, await createAdmin());
  await page.goto("/admin/catalog");
  const item = entry(page, scene.slug);
  const create = item.getByRole("button", { name: "Create draft" });
  const nothing = async () =>
    expect(
      await db.product.findUnique({ where: { slug: scene.slug } }),
    ).toBeNull();

  await create.click();
  await expect(item.getByRole("alert")).toContainText(
    `${scene.files[1].name} is missing in storage.`,
  );
  await nothing();

  await storeObject(
    `${scene.slug}/${scene.files[1].name}`,
    "too short",
    "image/png",
  );
  await create.click();
  await expect(item.getByRole("alert")).toContainText("different size");
  await nothing();
});

test("an invalid description shows its reason", async ({ page }) => {
  const scene = await upload({ price: 0 });
  await scene.store();
  await scene.describe();
  await signInAsAdmin(page, await createAdmin());
  await page.goto("/admin/catalog");

  const item = entry(page, scene.slug);
  await expect(item).toContainText("Enter a price above 0");
  await expect(item.getByRole("button")).toHaveCount(0);
});

test("the import API publishes only for the boolean true", async ({ page }) => {
  const scene = await upload();
  await scene.store();
  await scene.describe();
  await signInAsAdmin(page, await createAdmin());
  await page.goto("/admin/catalog");
  // From the page itself, so the request carries the shop's origin.
  const post = (body: object) =>
    page.evaluate(
      async (json) =>
        (
          await fetch("/api/admin/catalog/import", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: json,
          })
        ).status,
      JSON.stringify(body),
    );

  for (const publish of ["true", "false", 1, null, {}])
    expect(await post({ slug: scene.slug, publish })).toBe(400);
  expect(
    await db.product.findUnique({ where: { slug: scene.slug } }),
  ).toBeNull();

  expect(await post({ slug: scene.slug, publish: false })).toBe(200);
  const stored = await db.product.findUniqueOrThrow({
    where: { slug: scene.slug },
  });
  expect(stored.status).toBe("DRAFT");
});

test("the admin publishes an uploaded scene after confirming", async ({ page }) => {
  const scene = await upload();
  await scene.store();
  await scene.describe();
  await signInAsAdmin(page, await createAdmin());
  await page.goto("/admin/catalog");
  const item = entry(page, scene.slug);
  const publish = item.getByRole("button", { name: "Publish now" });
  const dialog = page.getByRole("dialog", { name: "Publish scene?" });

  await publish.click();
  await expect(dialog).toContainText(scene.name);
  await expect(dialog).toContainText("€4.50");
  await expect(dialog).toContainText("goes on sale immediately");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(publish).toBeFocused();
  expect(
    await db.product.findUnique({ where: { slug: scene.slug } }),
  ).toBeNull();

  await publish.click();
  await dialog.getByRole("button", { name: "Publish now" }).click();
  await page.waitForURL(`**/admin/catalog/${scene.slug}`);

  const stored = await db.product.findUniqueOrThrow({
    where: { slug: scene.slug },
    include: { files: true },
  });
  expect(stored.status).toBe("LIVE");
  expect(stored.files).toHaveLength(scene.files.length);
  const audit = await db.auditLog.findFirstOrThrow({
    where: { action: "catalog.scene.create", targetId: scene.slug },
  });
  expect(audit.after).toMatchObject({ status: "LIVE" });

  expect((await page.goto(`/product/${scene.slug}`))?.status()).toBe(200);
  // Not the home page: it shows the first few live scenes only.
  await page.goto("/category/nature");
  await expect(
    page.locator(`a[href="/product/${scene.slug}"]`).first(),
  ).toBeVisible();
  const sitemap = await page.request.get("/sitemap.xml");
  expect(await sitemap.text()).toContain(`/product/${scene.slug}`);
});

test("publishing with a missing file shows why and creates nothing", async ({
  page,
}) => {
  const scene = await upload();
  await scene.store([scene.files[0].name]);
  await scene.describe();
  await signInAsAdmin(page, await createAdmin());
  await page.goto("/admin/catalog");
  const item = entry(page, scene.slug);

  await item.getByRole("button", { name: "Publish now" }).click();
  const dialog = page.getByRole("dialog", { name: "Publish scene?" });
  await dialog.getByRole("button", { name: "Publish now" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    `${scene.files[1].name} is missing in storage.`,
  );
  expect(
    await db.product.findUnique({ where: { slug: scene.slug } }),
  ).toBeNull();
});
