import type { Metadata } from "next";
import { AdminPlaceholder } from "@/components/admin-placeholder";
import { requireAdmin } from "@/lib/admin";

export const metadata: Metadata = { title: "Admin · Settings" };

export default async function AdminSettingsPage() {
  await requireAdmin();
  return <AdminPlaceholder title="Settings" />;
}
