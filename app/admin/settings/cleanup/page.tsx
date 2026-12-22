import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { previewCleanup } from "@/lib/cleanup";
import { cleanupConfig, cleanupSettings, previewEnv } from "@/lib/cleanup-rules";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Admin · Data cleanup" };
export const dynamic = "force-dynamic";

const cell = "py-3 pr-4 last:pr-0";

/** What the daily cleanup would delete now. This page only reads. */
export default async function AdminCleanupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const env = previewEnv(process.env, await searchParams);
  const config = cleanupConfig(env);
  const rows = await previewCleanup(prisma, {
    now: new Date(),
    config,
    env,
  });
  return (
    <main className="space-y-8">
      <div className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Data cleanup</h1>
        <p>
          <Link href="/admin/settings/health">Back to system health</Link>
        </p>
        <p className="max-w-2xl text-ink-mute">
          What the daily run would delete if it ran now. Nothing is deleted from
          this page. Orders are never deleted. Backups keep deleted data until
          they expire themselves.
        </p>
      </div>

      {config.problems.length > 0 && (
        <ul className="space-y-1 text-danger">
          {config.problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line">
              {["Data", "Table", "Due", "Rows"].map((head) => (
                <th key={head} scope="col" className={cell}>
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-line align-top">
                <th scope="row" className={`${cell} font-medium`}>
                  {row.label}
                </th>
                <td className={`${cell} font-mono text-xs`}>{row.model}</td>
                <td className={cell}>
                  {row.limit ?? "Off"}
                  {row.setting && (
                    <span className="block font-mono text-xs break-all text-ink-mute">
                      {row.setting}
                    </span>
                  )}
                </td>
                <td className={`${cell} tabular-nums`}>{row.rows ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section aria-labelledby="try-title" className="max-w-md space-y-4">
        <h2 id="try-title">Try a period</h2>
        <p className="text-ink-mute">
          Counts the rows for these periods in days. It does not change the
          settings: those are environment variables of the server.
        </p>
        <form method="get" className="space-y-3">
          {Object.values(cleanupSettings).map(({ name, min }) => (
            <label key={name} className="block space-y-1">
              <span className="form-label font-mono text-xs break-all">{name}</span>
              <input
                type="number"
                name={name}
                min={min}
                defaultValue={env[name] ?? ""}
                className="field"
              />
            </label>
          ))}
          <button type="submit" className="btn-secondary">
            Count rows
          </button>
        </form>
      </section>
    </main>
  );
}
