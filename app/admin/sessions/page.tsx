import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin";
import { browserName } from "@/lib/admin-session-rules";
import { listAdminSessions } from "@/lib/admin-sessions";
import { SessionList } from "./session-list";

export const metadata: Metadata = {
  title: "Admin · Sessions",
  robots: { index: false, follow: false },
};

const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

export default async function AdminSessionsPage() {
  const current = await requireAdmin();
  const sessions = await listAdminSessions(current.user.id);

  return (
    <main className="space-y-8">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Sessions</h1>
        <p className="text-ink-mute">
          Where your admin account is signed in right now.
        </p>
      </header>

      <SessionList
        sessions={sessions.map((session) => ({
          id: session.id,
          current: session.id === current.session.id,
          browser: browserName(session.userAgent),
          ip: session.ipAddress || "Unknown",
          started: date.format(session.createdAt),
          renewed: date.format(session.updatedAt),
          expires: date.format(session.expiresAt),
        }))}
      />
    </main>
  );
}
