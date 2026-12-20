import Link from "next/link";
import { periodOptions, type Period } from "@/lib/report-period";

/** Preset links plus a custom range form. Plain GET, no client JS. */
export function AdminPeriodFilter({
  basePath,
  period,
}: {
  basePath: string;
  period: Period;
}) {
  return (
    <div className="space-y-3">
      <nav aria-label="Period" className="flex flex-wrap gap-2">
        {periodOptions.map((option) => {
          const active = option.key === period.key;
          return (
            <Link
              key={option.key}
              href={`${basePath}?period=${option.key}`}
              aria-current={active ? "true" : undefined}
              className={`rounded-sm px-3 py-2 text-sm font-medium hover:no-underline ${
                active
                  ? "bg-action text-on-action"
                  : "border border-line-strong bg-canvas hover:bg-surface"
              }`}
            >
              {option.label}
            </Link>
          );
        })}
      </nav>
      <form method="get" action={basePath} className="flex flex-wrap items-end gap-3 text-sm">
        <label className="space-y-1">
          <span className="form-label text-ink-mute">From</span>
          <input
            type="date"
            name="from"
            required
            defaultValue={period.fromDay}
            className="field"
          />
        </label>
        <label className="space-y-1">
          <span className="form-label text-ink-mute">To</span>
          <input
            type="date"
            name="to"
            required
            defaultValue={period.toDay}
            className="field"
          />
        </label>
        <button
          type="submit"
          className="btn-secondary"
        >
          Apply range
        </button>
      </form>
      <p className="text-sm text-ink-mute">
        {period.label} · days start at midnight Europe/Berlin
      </p>
    </div>
  );
}
