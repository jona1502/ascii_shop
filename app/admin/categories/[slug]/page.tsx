import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CategoryDelete } from "@/components/admin-category-delete";
import { CategoryForm } from "@/components/admin-category-form";
import { requireAdmin } from "@/lib/admin";
import { visibleStatuses } from "@/lib/catalog-rules";
import { categoryDeleteBlocker } from "@/lib/category-rules";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Admin · Edit category" };

type Props = { params: Promise<{ slug: string }> };

export default async function EditCategoryPage({ params }: Props) {
  await requireAdmin();
  const { slug } = await params;
  const category = await prisma.category.findUnique({
    where: { slug },
    select: {
      slug: true,
      name: true,
      description: true,
      hidden: true,
      coverScene: true,
      products: {
        orderBy: { sortOrder: "asc" },
        select: { slug: true, name: true, status: true },
      },
    },
  });
  if (!category) notFound();
  // Only scenes the shop shows have a picture there.
  const covers = category.products.filter((scene) =>
    (visibleStatuses as readonly string[]).includes(scene.status),
  );
  const coverScene = covers.some((scene) => scene.slug === category.coverScene)
    ? category.coverScene!
    : "";

  return (
    <main className="space-y-10">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">
          <Link href="/admin/categories">&gt; categories</Link>
        </p>
        <h1>{category.name}</h1>
      </header>
      <CategoryForm
        key={category.slug}
        mode="edit"
        initial={{
          slug: category.slug,
          name: category.name,
          description: category.description,
          hidden: category.hidden,
          coverScene,
        }}
        scenes={covers}
      />
      <CategoryDelete
        slug={category.slug}
        blocker={categoryDeleteBlocker(category.products.length)}
      />
    </main>
  );
}
