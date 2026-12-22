import { cache } from "react";
import { isListedCategory } from "./category-rules";
import { visibleStatuses } from "./catalog-rules";
import { prisma } from "./db";

/**
 * All categories in their order, hidden and empty ones included. One query,
 * shared within a request like the catalog, so admin changes show at once.
 */
export const getCategories = cache(async () => {
  const rows = await prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { slug: "asc" }],
    select: {
      slug: true,
      name: true,
      description: true,
      hidden: true,
      coverScene: true,
      _count: {
        select: {
          products: {
            where: { status: { in: [...visibleStatuses] }, primaryId: null },
          },
        },
      },
    },
  });
  return rows.map(({ _count, ...category }) => ({
    ...category,
    listed: isListedCategory({
      hidden: category.hidden,
      sceneCount: _count.products,
    }),
  }));
});

/** The categories the shop offers. */
export async function getListedCategories() {
  return (await getCategories()).filter((category) => category.listed);
}

/**
 * Links for the navbar and the 404 page, which are also part of pages that
 * need no database. Without one they are left out instead of failing the page.
 */
export async function getCategoryLinks() {
  try {
    const categories = await getListedCategories();
    return categories.map(({ slug, name }) => ({ slug, name }));
  } catch (error) {
    console.error("[categories] read failed, leaving out the links", {
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return [];
  }
}
