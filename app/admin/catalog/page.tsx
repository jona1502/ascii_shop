import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { Prisma } from "@prisma/client";
import {
  FeaturedToggle,
  ReorderButtons,
} from "@/components/admin-catalog-row-actions";
import { NewScenes } from "@/components/admin-new-scenes";
import { priceText } from "@/components/price-text";
import { requireAdmin } from "@/lib/admin";
import {
  parseCatalogFilter,
  productStatuses,
  statusLabels,
} from "@/lib/catalog-admin";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Admin · Catalog" };

type Props = {
  searchParams: Promise<{
    status?: string | string[];
    category?: string | string[];
  }>;
};

export default async function AdminCatalogPage({ searchParams }: Props) {
  await requireAdmin();
  const filter = parseCatalogFilter(await searchParams);
  const filtered = filter.status !== null || filter.category !== null;
  const where: Prisma.ProductWhereInput = {
    ...(filter.status && { status: filter.status }),
    ...(filter.category && { category: { slug: filter.category } }),
  };
  const [scenes, categories] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy: [{ sortOrder: "asc" }, { slug: "asc" }],
      select: {
        slug: true,
        name: true,
        status: true,
        price: true,
        featured: true,
        sortOrder: true,
        variantLabel: true,
        customOrderId: true,
        category: { select: { name: true } },
        primary: { select: { slug: true } },
        _count: { select: { files: true } },
      },
    }),
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: { slug: true, name: true },
    }),
  ]);

  return (
    <main className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
          <h1>Catalog</h1>
        </div>
        <Link href="/admin/catalog/new" className="btn">
          New scene
        </Link>
      </header>

      {/* Asks storage, so the list does not wait for it. */}
      <Suspense>
        <NewScenes />
      </Suspense>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="form-label space-y-1">
          Status
          <select
            name="status"
            defaultValue={filter.status ?? ""}
            className="field w-44 font-normal"
          >
            <option value="">All statuses</option>
            {productStatuses.map((status) => (
              <option key={status} value={status}>
                {statusLabels[status]}
              </option>
            ))}
          </select>
        </label>
        <label className="form-label space-y-1">
          Category
          <select
            name="category"
            defaultValue={filter.category ?? ""}
            className="field w-44 font-normal"
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category.slug} value={category.slug}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn-secondary">
          Filter
        </button>
        {filtered && (
          <Link href="/admin/catalog" className="py-3 text-sm text-ink-mute">
            Reset
          </Link>
        )}
      </form>

      {scenes.length === 0 ? (
        <p className="text-ink-mute">
          {filtered ? "No scenes match this filter." : "No scenes yet."}
        </p>
      ) : (
        // relative keeps the hidden texts inside the scroll box.
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">
              Scenes in catalog order. Moving a scene changes its position
              in the whole catalog.
            </caption>
            <thead className="border-b border-line text-ink-mute">
              <tr>
                <th className="py-2 pr-4 font-medium">Order</th>
                <th className="py-2 pr-4 font-medium">Scene</th>
                <th className="py-2 pr-4 font-medium">Category</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 pr-4 text-right font-medium">Price</th>
                <th className="py-2 pr-4 text-right font-medium">Files</th>
                <th className="py-2 pr-4 font-medium">Featured</th>
                <th className="py-2 font-medium">
                  <span className="sr-only">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {scenes.map((scene, index) => (
                <tr key={scene.slug} className="border-b border-line">
                  <td className="py-3 pr-4">
                    <span className="flex items-center gap-3">
                      <span className="w-8 tabular-nums text-ink-mute">
                        {scene.sortOrder}
                      </span>
                      {!scene.customOrderId && (
                        <ReorderButtons
                          slug={scene.slug}
                          name={scene.name}
                          canMoveUp={filtered || index > 0}
                          canMoveDown={filtered || index < scenes.length - 1}
                        />
                      )}
                    </span>
                  </td>
                  <td className="py-3 pr-4">
                    <Link
                      href={`/admin/catalog/${scene.slug}`}
                      className="font-medium"
                    >
                      {scene.name}
                    </Link>
                    <span className="block font-mono text-xs text-ink-mute">
                      {scene.slug}
                      {scene.primary &&
                        ` · ${scene.variantLabel ?? "variant"} of ${scene.primary.slug}`}
                    </span>
                  </td>
                  <td className="py-3 pr-4">{scene.category.name}</td>
                  <td className="py-3 pr-4">
                    <span
                      className={
                        scene.status === "LIVE"
                          ? "font-medium"
                          : "text-ink-mute"
                      }
                    >
                      {scene.customOrderId
                        ? "Private"
                        : statusLabels[scene.status]}
                    </span>
                  </td>
                  <td className="py-3 pr-4 text-right tabular-nums">
                    {priceText(scene.price)}
                  </td>
                  <td className="py-3 pr-4 text-right tabular-nums">
                    {scene._count.files}
                  </td>
                  <td className="py-3 pr-4">
                    {scene.customOrderId ? (
                      <span className="text-ink-mute">—</span>
                    ) : (
                      <FeaturedToggle
                        slug={scene.slug}
                        name={scene.name}
                        featured={scene.featured}
                      />
                    )}
                  </td>
                  <td className="py-3 text-right">
                    <Link href={`/admin/catalog/${scene.slug}`}>
                      {scene.customOrderId ? "View" : "Edit"}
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
