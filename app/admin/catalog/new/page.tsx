import type { Metadata } from "next";
import Link from "next/link";
import { SceneForm } from "@/components/admin-scene-form";
import { emptyScene } from "@/components/admin-scene-values";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Admin · New scene" };

export default async function NewScenePage() {
  await requireAdmin();
  const [categories, primaries] = await Promise.all([
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      select: { slug: true, name: true },
    }),
    prisma.product.findMany({
      where: { primaryId: null, customOrderId: null },
      orderBy: { sortOrder: "asc" },
      select: { slug: true, name: true },
    }),
  ]);
  return (
    <main className="space-y-8">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">
          <Link href="/admin/catalog" className="inline-block py-1">
            &gt; catalog
          </Link>
        </p>
        <h1>New scene</h1>
        <p className="text-ink-mute">
          Create the scene as a draft, upload its files, then set it live.
        </p>
      </header>
      <SceneForm
        mode="create"
        initial={{ ...emptyScene, category: categories[0]?.slug ?? "" }}
        categories={categories}
        primaries={primaries}
        fileCount={0}
      />
    </main>
  );
}
