import { Prisma } from "@prisma/client";
import type { AuditClient, AuditEntry } from "./admin-action";
import { moveInOrder } from "./catalog-admin";
import { Rejection } from "./catalog-admin-service";
import { revalidateCategories } from "./catalog-revalidate";
import {
  categoryDeleteBlocker,
  parseCategoryInput,
  type CategoryInput,
} from "./category-rules";
import { prisma } from "./db";

// The category admin's database operations, in the manner of
// catalog-admin-service.ts: every mutation writes its audit entry in the same
// transaction, and a Rejection becomes a JSON error.

type Audit = (entry: AuditEntry, db?: AuditClient) => Promise<void>;

const select = {
  slug: true,
  name: true,
  description: true,
  hidden: true,
  coverScene: true,
  sortOrder: true,
} satisfies Prisma.CategorySelect;

const target = (slug: string) => ({ targetType: "Category", targetId: slug });
const notFound = () => new Rejection("Category not found.", 404);
const taken = "A category with this slug already exists.";

function invalid(errors: Record<string, string>) {
  return new Rejection(Object.values(errors)[0], 400, errors);
}

export async function createCategory(
  body: Record<string, unknown>,
  audit: Audit,
) {
  const result = parseCategoryInput(body, "create");
  if (!result.ok) throw invalid(result.errors);
  // A new category has no scenes, so there is no cover to choose yet.
  const input: CategoryInput = { ...result.value, coverScene: null };
  try {
    await prisma.$transaction(async (tx) => {
      const last = await tx.category.aggregate({ _max: { sortOrder: true } });
      const created = await tx.category.create({
        data: { ...input, sortOrder: (last._max.sortOrder ?? -1) + 1 },
        select,
      });
      await audit(
        {
          action: "catalog.category.create",
          ...target(created.slug),
          after: created,
        },
        tx,
      );
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      throw new Rejection(taken, 409, { slug: taken });
    throw error;
  }
  revalidateCategories();
  return { slug: input.slug };
}

export async function updateCategory(
  slug: string,
  body: Record<string, unknown>,
  audit: Audit,
) {
  const result = parseCategoryInput(body, "update");
  if (!result.ok) throw invalid(result.errors);
  const patch = result.value;
  await prisma.$transaction(async (tx) => {
    const before = await tx.category.findUnique({ where: { slug }, select });
    if (!before) throw notFound();
    const keys = (Object.keys(patch) as (keyof typeof patch)[]).filter(
      (key) => patch[key] !== before[key],
    );
    if (!keys.length) return;
    if (
      keys.includes("coverScene") &&
      patch.coverScene &&
      !(await tx.product.findFirst({
        where: { slug: patch.coverScene, category: { slug } },
        select: { id: true },
      }))
    )
      throw invalid({ coverScene: "Pick a scene of this category." });
    const after = await tx.category.update({
      where: { slug },
      data: patch,
      select,
    });
    await audit(
      {
        action: "catalog.category.update",
        ...target(slug),
        before: Object.fromEntries(keys.map((key) => [key, before[key]])),
        after: Object.fromEntries(keys.map((key) => [key, after[key]])),
      },
      tx,
    );
  });
  revalidateCategories();
  return { slug };
}

export async function deleteCategory(slug: string, audit: Audit) {
  try {
    await prisma.$transaction(async (tx) => {
      const row = await tx.category.findUnique({
        where: { slug },
        select: { ...select, _count: { select: { products: true } } },
      });
      if (!row) throw notFound();
      const { _count, ...before } = row;
      const blocked = categoryDeleteBlocker(_count.products);
      if (blocked) throw new Rejection(blocked, 409);
      await tx.category.delete({ where: { slug } });
      await audit(
        { action: "catalog.category.delete", ...target(slug), before },
        tx,
      );
    });
  } catch (error) {
    // A scene arrived between the count and the delete.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    )
      throw new Rejection(categoryDeleteBlocker(1)!, 409);
    throw error;
  }
  revalidateCategories();
  return { slug };
}

export async function reorderCategory(
  body: Record<string, unknown>,
  audit: Audit,
) {
  const { slug, direction } = body;
  if (typeof slug !== "string" || (direction !== "up" && direction !== "down"))
    throw new Rejection("Invalid request.");
  await prisma.$transaction(async (tx) => {
    const rows = await tx.category.findMany({
      select: { slug: true, sortOrder: true },
    });
    if (!rows.some((row) => row.slug === slug)) throw notFound();
    const changes = moveInOrder(rows, slug, direction);
    if (!changes.length) return;
    for (const change of changes)
      await tx.category.update({
        where: { slug: change.slug },
        data: { sortOrder: change.sortOrder },
      });
    const old = new Map(rows.map((row) => [row.slug, row.sortOrder]));
    await audit(
      {
        action: "catalog.category.reorder",
        ...target(slug),
        before: Object.fromEntries(changes.map((c) => [c.slug, old.get(c.slug) ?? null])),
        after: Object.fromEntries(changes.map((c) => [c.slug, c.sortOrder])),
      },
      tx,
    );
  });
  revalidateCategories();
  return { slug };
}
