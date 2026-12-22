import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { listAuditEntries } from "@/lib/audit";
import {
  actionLabel,
  auditHref,
  describeChanges,
  isAuditFiltered,
  parseAuditFilter,
  preview,
  previewLength,
  targetHistoryHref,
  targetLabel,
  type AuditParams,
  type Change,
} from "@/lib/audit-rules";

export const metadata: Metadata = {
  title: "Admin · Audit log",
  robots: { index: false, follow: false },
};

const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

/** A long value: its preview, and the whole text on demand. */
function Value({ text, other }: { text: string; other?: string }) {
  if (text.length <= previewLength) return text;
  return (
    <>
      {preview(text, other)}
      <details>
        <summary className="min-h-6 cursor-pointer underline">Full text</summary>
        <span className="block">{text}</span>
      </details>
    </>
  );
}

function ChangeValue({ change }: { change: Change }) {
  switch (change.kind) {
    case "changed":
      return (
        <>
          <span className="text-ink-mute">
            <Value text={change.before} other={change.after} />
          </span>
          <span aria-hidden="true"> → </span>
          <span className="sr-only"> changed to </span>
          <Value text={change.after} other={change.before} />
        </>
      );
    case "added":
      return <Value text={change.after} />;
    case "removed":
      return (
        <>
          <span className="text-ink-mute">was </span>
          <Value text={change.before} />
        </>
      );
    case "same":
      return (
        <>
          <Value text={change.after} />
          <span className="text-ink-mute"> (unchanged)</span>
        </>
      );
  }
}

function Changes({
  action,
  before,
  after,
}: {
  action: string;
  before: unknown;
  after: unknown;
}) {
  const { rows, more } = describeChanges(action, before, after);
  if (!rows.length) return <span className="text-ink-mute">—</span>;
  return (
    <dl className="space-y-1">
      {rows.map((change, index) => (
        <div key={index}>
          <dt className="inline font-medium">{change.field}: </dt>
          <dd className="inline whitespace-pre-wrap">
            <ChangeValue change={change} />
          </dd>
        </div>
      ))}
      {more > 0 && (
        <div className="text-ink-mute">
          {more} more {more === 1 ? "field" : "fields"} not shown
        </div>
      )}
    </dl>
  );
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<AuditParams>;
}) {
  await requireAdmin();
  const { filter, page: requested } = parseAuditFilter(await searchParams);
  const { entries, total, page, pages, actions, types } =
    await listAuditEntries(filter, requested);
  const filtered = isAuditFiltered(filter);
  // A selected value without entries must stay visible in the select.
  const withSelected = (options: string[], selected: string | null) =>
    selected && !options.includes(selected) ? [...options, selected] : options;

  return (
    <main className="space-y-8">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Audit log</h1>
        <p className="text-ink-mute">
          {total} {total === 1 ? "entry" : "entries"}
          {filtered && " matching the filter"}
        </p>
      </header>

      {/* The key resets the fields when a link changes the filter. */}
      <form
        key={auditHref(filter, 1)}
        role="search"
        action="/admin/audit"
        className="flex flex-wrap items-end gap-3"
      >
        <label className="form-label space-y-1">
          Action
          <select
            name="action"
            defaultValue={filter.action ?? ""}
            className="field w-64"
          >
            <option value="">All actions</option>
            {withSelected(actions, filter.action).map((action) => (
              <option key={action} value={action}>
                {actionLabel(action)}
              </option>
            ))}
          </select>
        </label>
        <label className="form-label space-y-1">
          Target
          <select
            name="target"
            defaultValue={filter.target ?? ""}
            className="field w-48"
          >
            <option value="">All targets</option>
            {withSelected(types, filter.target).map((type) => (
              <option key={type} value={type}>
                {targetLabel(type)}
              </option>
            ))}
          </select>
        </label>
        <label className="form-label w-64 space-y-1">
          Target id
          <input
            className="field"
            name="id"
            defaultValue={filter.id ?? ""}
            placeholder="Account or order id, slug"
            maxLength={64}
          />
        </label>
        <label className="form-label space-y-1">
          From
          <input
            type="date"
            name="from"
            defaultValue={filter.from ?? ""}
            className="field w-44"
          />
        </label>
        <label className="form-label space-y-1">
          To
          <input
            type="date"
            name="to"
            defaultValue={filter.to ?? ""}
            className="field w-44"
          />
        </label>
        <button className="btn">Filter</button>
        {filtered && (
          <Link href="/admin/audit" className="btn-secondary">
            Clear
          </Link>
        )}
      </form>

      {entries.length === 0 ? (
        <p className="text-ink-mute">No entries found.</p>
      ) : (
        // Positioned, so the screen reader text scrolls with the table.
        <div
          tabIndex={0}
          role="region"
          aria-label="Table: Date, Actor, Action, Target, Changes"
          className="relative overflow-x-auto"
        >
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-ink-mute">
              <tr>
                <th className="py-2 pr-4 font-medium">Date</th>
                <th className="py-2 pr-4 font-medium">Actor</th>
                <th className="py-2 pr-4 font-medium">Action</th>
                <th className="py-2 pr-4 font-medium">Target</th>
                <th className="py-2 font-medium">Changes</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-b border-line align-top">
                  <td className="py-3 pr-4 whitespace-nowrap">
                    {date.format(entry.createdAt)}
                  </td>
                  <td className="min-w-40 py-3 pr-4 break-all">
                    {entry.actorEmail || "Unknown"}
                    {entry.ip && (
                      <span className="block font-mono text-xs text-ink-mute">
                        {entry.ip}
                      </span>
                    )}
                  </td>
                  <td className="min-w-40 py-3 pr-4 wrap-anywhere">
                    {actionLabel(entry.action)}
                    <span className="block font-mono text-xs text-ink-mute">
                      {entry.action}
                    </span>
                  </td>
                  <td className="min-w-40 py-3 pr-4 wrap-anywhere">
                    {entry.targetType ? (
                      <>
                        {targetLabel(entry.targetType)}
                        {entry.href ? (
                          <Link
                            href={entry.href}
                            className="block font-mono text-xs underline"
                          >
                            {entry.targetId ?? "Open"}
                          </Link>
                        ) : (
                          entry.targetId && (
                            <span className="block font-mono text-xs">
                              {entry.targetId}
                            </span>
                          )
                        )}
                        {entry.targetId && !filter.id && (
                          <Link
                            href={targetHistoryHref(
                              entry.targetType,
                              entry.targetId,
                            )}
                            className="block text-xs text-ink-mute underline"
                          >
                            All entries
                          </Link>
                        )}
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="min-w-64 py-3 wrap-anywhere">
                    <Changes
                      action={entry.action}
                      before={entry.before}
                      after={entry.after}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
          {page > 1 ? (
            <Link href={auditHref(filter, page - 1)} className="btn-secondary">
              Previous
            </Link>
          ) : (
            <span className="text-ink-faint">Previous</span>
          )}
          <span className="text-ink-mute">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={auditHref(filter, page + 1)} className="btn-secondary">
              Next
            </Link>
          ) : (
            <span className="text-ink-faint">Next</span>
          )}
        </nav>
      )}
    </main>
  );
}
