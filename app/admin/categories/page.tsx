import type { Metadata } from "next";
import Link from "next/link";
import { ReorderButtons } from "@/components/admin-catalog-row-actions";
import { requireAdmin } from "@/lib/admin";
import { getCategories } from "@/lib/categories";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Admin · Categories" };

export default async function AdminCategoriesPage() {
  await requireAdmin();
  const [categories, counts] = await Promise.all([
    getCategories(),
    prisma.category.findMany({
      select: { slug: true, _count: { select: { products: true } } },
    }),
  ]);
  const sceneCounts = new Map(
    counts.map(({ slug, _count }) => [slug, _count.products]),
  );

  return (
    <main className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
          <h1>Categories</h1>
        </div>
        <Link href="/admin/categories/new" className="btn">
          New category
        </Link>
      </header>

      {categories.length === 0 ? (
        <p className="text-ink-mute">No categories yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">
              Categories in the order of the navbar.
            </caption>
            <thead className="border-b border-line text-ink-mute">
              <tr>
                <th className="py-2 pr-4 font-medium">Order</th>
                <th className="py-2 pr-4 font-medium">Category</th>
                <th className="py-2 pr-4 text-right font-medium">Scenes</th>
                <th className="py-2 pr-4 font-medium">Shop</th>
                <th className="py-2 font-medium">
                  <span className="sr-only">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category, index) => (
                <tr key={category.slug} className="border-b border-line">
                  <td className="py-3 pr-4">
                    <ReorderButtons
                      endpoint="/api/admin/categories/reorder"
                      slug={category.slug}
                      name={category.name}
                      canMoveUp={index > 0}
                      canMoveDown={index < categories.length - 1}
                    />
                  </td>
                  <td className="py-3 pr-4">
                    <Link
                      href={`/admin/categories/${category.slug}`}
                      className="font-medium"
                    >
                      {category.name}
                    </Link>
                    <span className="block font-mono text-xs text-ink-mute">
                      {category.slug}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-right tabular-nums">
                    {sceneCounts.get(category.slug) ?? 0}
                  </td>
                  <td className="py-3 pr-4">
                    {category.listed ? (
                      <span className="font-medium">Shown</span>
                    ) : (
                      <span className="text-ink-mute">
                        {category.hidden ? "Hidden" : "No visible scene"}
                      </span>
                    )}
                  </td>
                  <td className="py-3 text-right">
                    <Link href={`/admin/categories/${category.slug}`}>
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
