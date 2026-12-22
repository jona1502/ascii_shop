import type { Metadata } from "next";
import Link from "next/link";
import { CategoryForm } from "@/components/admin-category-form";
import { requireAdmin } from "@/lib/admin";

export const metadata: Metadata = { title: "Admin · New category" };

export default async function NewCategoryPage() {
  await requireAdmin();
  return (
    <main className="space-y-8">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">
          <Link href="/admin/categories">&gt; categories</Link>
        </p>
        <h1>New category</h1>
        <p className="text-ink-mute">
          It appears in the shop as soon as one of its scenes is visible.
        </p>
      </header>
      <CategoryForm
        mode="create"
        initial={{
          slug: "",
          name: "",
          description: "",
          hidden: false,
          coverScene: "",
        }}
        scenes={[]}
      />
    </main>
  );
}
