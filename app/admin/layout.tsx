import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin-nav";
import { requireAdmin } from "@/lib/admin";
import { noindex } from "@/lib/seo";

export const metadata = { robots: noindex };

/**
 * Guards every page below /admin. Layouts are not re-rendered on client
 * navigation, so each page still calls requireAdmin() itself.
 */
export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requireAdmin();
  return (
    <div className="wrap flex flex-col gap-6 py-8 md:flex-row md:gap-12 md:py-12">
      <AdminNav />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
