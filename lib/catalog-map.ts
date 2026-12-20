// Pure mapping from database rows to the domain Product the shop renders.
// Type imports only, so the tests can load this file directly.
import type { Category, Product, Variant } from "./types";

/** The part of a Product row (with relations) that the shop reads. */
export type CatalogRow = {
  slug: string;
  name: string;
  description: string;
  status: string;
  price: number;
  featured?: boolean;
  groupName: string | null;
  variantLabel: string | null;
  sortOrder: number;
  category: { slug: string };
  primary: { slug: string } | null;
  files: { key: string; sortOrder: number }[];
};

const bySortOrder = (a: { sortOrder: number }, b: { sortOrder: number }) =>
  a.sortOrder - b.sortOrder;

/**
 * Maps rows to products, ordered by sortOrder. Pass only the rows that are
 * visible: variant groups are built from the rows given, so a hidden member
 * drops out of the switch and a group of one is no group. A variant whose
 * primary is not among the rows is hidden too and is left out. Set
 * `requirePrimary: false` for lookups by slug (paid orders), where the
 * primary may be absent on purpose.
 */
export function buildProducts(
  allRows: readonly CatalogRow[],
  { requirePrimary = true }: { requirePrimary?: boolean } = {},
): Product[] {
  const present = new Set(allRows.map((row) => row.slug));
  const rows = requirePrimary
    ? allRows.filter((row) => !row.primary || present.has(row.primary.slug))
    : allRows;
  const members = new Map<string, CatalogRow[]>();
  for (const row of rows) {
    if (!row.primary || !present.has(row.primary.slug)) continue;
    members.set(row.primary.slug, [
      ...(members.get(row.primary.slug) ?? []),
      row,
    ]);
  }

  return [...rows].sort(bySortOrder).map((row): Product => {
    const product: Product = {
      slug: row.slug,
      name: row.name,
      description: row.description,
      category: row.category.slug as Category,
      available: row.status === "LIVE",
      packages: [
        {
          id: "komplett",
          name: "Wallpaper pack",
          price: row.price,
          files: [...row.files].sort(bySortOrder).map(({ key }) => key),
        },
      ],
    };
    if (row.featured) product.featured = true;
    if (row.groupName !== null) product.groupName = row.groupName;
    if (row.primary) product.variantOf = row.primary.slug;
    const children = members.get(row.slug);
    if (children) {
      const group: Variant[] = [row, ...children.sort(bySortOrder)].map(
        (member) => ({ slug: member.slug, label: member.variantLabel ?? "" }),
      );
      product.variants = group;
    }
    return product;
  });
}
