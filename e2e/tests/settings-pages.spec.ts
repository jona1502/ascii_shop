// The settings pages of the admin: panels, the save bar and nothing lost.
import { signInAsAdmin } from "../support/auth";
import { createAdmin } from "../support/database";
import { expect, test } from "../support/fixtures";
import { settingsPageLabels as labels } from "../support/labels";

test("settings, health and cleanup are laid out in panels", async ({
  page,
}) => {
  await signInAsAdmin(page, await createAdmin());
  const main = page.getByRole("main");
  const panels = async (names: string[]) => {
    for (const name of names)
      await expect(
        main.getByRole("region", { name, exact: true }),
      ).toBeVisible();
    for (const width of [320, 390, 1024, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        ),
        `overflow at ${width}`,
      ).toBeLessThanOrEqual(0);
    }
  };

  await page.goto("/admin/settings");
  await panels(labels.panels);
  const save = main.getByRole("button", { name: labels.save });
  const status = main.getByRole("status");
  // Also on a small screen the button is there without scrolling.
  await page.setViewportSize({ width: 390, height: 700 });
  await expect(save).toBeInViewport();
  await expect(status).toBeEmpty();
  const maintenance = main.getByRole("checkbox", { name: labels.maintenance });
  await maintenance.check();
  await expect(status).toHaveText(labels.unsaved);
  await expect(status).toBeInViewport();
  await maintenance.uncheck();
  await expect(status).toBeEmpty();
  await main.getByLabel(labels.banner).fill("Back soon.");
  await expect(status).toHaveText(labels.unsaved);
  await save.click();
  await expect(status).toHaveText(labels.saved);
  await main.getByLabel(labels.banner).fill("");
  await save.click();
  await expect(status).toHaveText(labels.saved);

  await main.getByRole("link", { name: labels.cleanup, exact: true }).click();
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(
    labels.cleanup,
  );
  await panels(labels.cleanupPanels);

  await page.goto("/admin/settings");
  await main.getByRole("link", { name: labels.health, exact: true }).click();
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(
    labels.health,
  );
  await panels(labels.healthPanels);
  await expect(main.getByRole("term")).toHaveCount(labels.healthRows.length);
  for (const row of labels.healthRows)
    await expect(
      main.getByRole("term").filter({ hasText: row }).first(),
    ).toBeVisible();
});
