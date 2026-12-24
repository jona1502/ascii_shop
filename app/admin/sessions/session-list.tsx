"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi } from "@/components/admin-api";
import { ConfirmDialog } from "@/components/admin-confirm-dialog";
import { StatusMessage } from "@/components/status-message";

type Row = {
  id: string;
  current: boolean;
  browser: string;
  ip: string;
  started: string;
  renewed: string;
  expires: string;
};

/** What the open dialog ends: one session, or every other one. */
type Target = Row | "others";

export function SessionList({ sessions }: { sessions: Row[] }) {
  const router = useRouter();
  const [target, setTarget] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const others = sessions.filter((session) => !session.current).length;

  function open(next: Target) {
    setError("");
    setNotice("");
    setTarget(next);
  }

  async function end() {
    if (!target) return;
    setBusy(true);
    setError("");
    const path =
      target === "others"
        ? "/api/admin/sessions/end-others"
        : `/api/admin/sessions/${target.id}/end`;
    const result = await adminApi("POST", path, {});
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      // The list may be out of date, for example after a 404.
      router.refresh();
      return;
    }
    setNotice(target === "others" ? "Other sessions ended." : "Session ended.");
    setTarget(null);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div
        tabIndex={0}
        role="region"
        aria-label="Table: Browser, IP, Started, Last renewed, Expires"
        className="overflow-x-auto"
      >
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-ink-mute">
            <tr>
              <th className="py-2 pr-4 font-medium">Browser</th>
              <th className="py-2 pr-4 font-medium">IP</th>
              <th className="py-2 pr-4 font-medium">Started</th>
              <th className="py-2 pr-4 font-medium">Last renewed</th>
              <th className="py-2 font-medium">Expires</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => (
              <tr key={session.id} className="border-b border-line align-top">
                <td className="min-w-40 py-3 pr-4">
                  {session.browser}
                  {session.current ? (
                    <span className="block font-medium">This session</span>
                  ) : (
                    <button
                      type="button"
                      className="btn-secondary mt-2 block"
                      disabled={busy}
                      onClick={() => open(session)}
                    >
                      End session…
                    </button>
                  )}
                </td>
                <td className="py-3 pr-4 font-mono text-xs whitespace-nowrap">
                  {session.ip}
                </td>
                <td className="py-3 pr-4 whitespace-nowrap">
                  {session.started}
                </td>
                <td className="py-3 pr-4 whitespace-nowrap">
                  {session.renewed}
                </td>
                <td className="py-3 whitespace-nowrap">{session.expires}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-sm text-ink-mute">
        A session is renewed at most once a day, so “Last renewed” is not the
        last click. Use Sign out to end this session.
      </p>

      <button
        type="button"
        className="btn-secondary"
        disabled={busy || others === 0}
        onClick={() => open("others")}
      >
        End all other sessions…
      </button>
      <StatusMessage>{notice}</StatusMessage>

      <ConfirmDialog
        title={target === "others" ? "End all other sessions?" : "End session?"}
        open={target !== null}
        busy={busy}
        error={error}
        confirmLabel="End"
        onClose={() => setTarget(null)}
        onConfirm={end}
      >
        <p className="text-sm text-ink-mute">
          {target === "others"
            ? "Every browser except this one is signed out at once."
            : target &&
              `${target.browser} (IP ${target.ip}) is signed out at once.`}
        </p>
      </ConfirmDialog>
    </div>
  );
}
