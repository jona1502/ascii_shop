import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin";
import { loadSettings } from "@/lib/settings";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Admin · Settings" };
export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  await requireAdmin();
  const settings = await loadSettings();
  return (
    <main className="@container space-y-6">
      <div className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Settings</h1>
      </div>
      <SettingsForm initial={settings} />
    </main>
  );
}
