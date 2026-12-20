import type { Metadata } from "next";
import { AdminPlaceholder } from "@/components/admin-placeholder";
import { requireAdmin } from "@/lib/admin";

export const metadata: Metadata = { title: "Admin · Customers" };

export default async function AdminCustomersPage() {
  await requireAdmin();
  return <AdminPlaceholder title="Customers" />;
}
