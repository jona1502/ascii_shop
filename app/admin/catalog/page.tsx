import type { Metadata } from "next";
import { AdminPlaceholder } from "@/components/admin-placeholder";
import { requireAdmin } from "@/lib/admin";

export const metadata: Metadata = { title: "Admin · Catalog" };

export default async function AdminCatalogPage() {
  await requireAdmin();
  return <AdminPlaceholder title="Catalog" />;
}
