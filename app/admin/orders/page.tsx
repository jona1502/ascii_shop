import type { Metadata } from "next";
import { AdminPlaceholder } from "@/components/admin-placeholder";
import { requireAdmin } from "@/lib/admin";

export const metadata: Metadata = { title: "Admin · Orders" };

export default async function AdminOrdersPage() {
  await requireAdmin();
  return <AdminPlaceholder title="Orders" />;
}
