import type { Metadata } from "next";
import { AdminPlaceholder } from "@/components/admin-placeholder";
import { requireAdmin } from "@/lib/admin";

export const metadata: Metadata = { title: "Admin · Exports" };

export default async function AdminExportsPage() {
  await requireAdmin();
  return <AdminPlaceholder title="Exports" />;
}
