import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { AdminPanel } from "@/components/admin-panel";
import { requireAdmin } from "@/lib/admin";
import { previewCleanup } from "@/lib/cleanup";
import { cleanupConfig, cleanupSettings, previewEnv } from "@/lib/cleanup-rules";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Admin · Data cleanup" };
export const dynamic = "force-dynamic";

const cell = "py-2 pr-4 last:pr-0";
/** On a phone the table name moves below the data label. */
const wideOnly = "@max-lg:hidden";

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
    <main className="@container space-y-6">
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

      <div className="grid items-start gap-4 @5xl:grid-cols-3">
        <AdminPanel id="due-title" title="Due now" className="@5xl:col-span-2">
          <div
            tabIndex={0}
            role="region"
            aria-label="Cleanup preview"
            className="overflow-x-auto"
          >
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line">
                  {["Data", "Table", "Due", "Rows"].map((head) => (
                    <th
                      key={head}
                      scope="col"
                      className={`${cell} ${head === "Table" ? wideOnly : ""}`}
                    >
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
                      <span className="block font-mono text-xs font-normal text-ink-mute @lg:hidden">
                        {row.model}
                      </span>
                    </th>
                    <td className={`${cell} ${wideOnly} font-mono text-xs`}>
                      {row.model}
                    </td>
                    <td className={cell}>
                      {row.limit ?? "Off"}
                      {row.setting && (
                        <span className="block font-mono text-xs break-words text-ink-mute">
                          {/* A narrow column breaks after an underscore. */}
                          {row.setting.split("_").map((part, index) => (
                            <Fragment key={index}>
                              {index > 0 && (
                                <>
                                  _<wbr />
                                </>
                              )}
                              {part}
                            </Fragment>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className={`${cell} tabular-nums`}>{row.rows ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AdminPanel>

        <AdminPanel id="try-title" title="Try a period">
          <p className="text-sm text-ink-mute">
            Counts the rows for these periods in days. It does not change the
            settings: those are environment variables of the server.
          </p>
          <form method="get" className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-1">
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
            <button type="submit" className="btn-secondary self-end justify-self-start">
              Count rows
            </button>
          </form>
        </AdminPanel>
      </div>
    </main>
  );
}
