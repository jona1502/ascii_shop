import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { loadSettings } from "@/lib/settings";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Admin · Settings" };
export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  await requireAdmin();
  const settings = await loadSettings();
  return (
    <main className="space-y-8">
      <div className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Settings</h1>
        <p>
          <Link href="/admin/settings/health" className="inline-block py-1">System health</Link>
        </p>
      </div>
      <SettingsForm initial={settings} />
    </main>
  );
}
