import { signInAsAdmin } from "../support/auth";
import { createAdmin, db, unique } from "../support/database";
import { expect, test } from "../support/fixtures";

test("a change late in a long value is visible in the audit log", async ({
  page,
}) => {
  const admin = await createAdmin();
  const id = `long_${unique()}`;
  const start = "a sentence about the scene ".repeat(60);
  await db.auditLog.create({
    data: {
      actorEmail: admin.email,
      action: "catalog.scene.update",
      targetType: "Product",
      targetId: id,
      before: { description: `${start}ending with rain` },
      after: { description: `${start}ending with snow` },
    },
  });
  await signInAsAdmin(page, admin);
  await page.goto(`/admin/audit?id=${id}`);

  const changes = page.getByRole("main").locator("dd");
  // innerText leaves out what is still folded.
  for (const end of ["ending with rain", "ending with snow"])
    await expect(changes).toContainText(end, { useInnerText: true });
  const full = changes.getByText(`${start}ending with snow`);
  await expect(full).toBeHidden();
  await changes.getByText("Full text").last().click();
  await expect(full).toBeVisible();
});
