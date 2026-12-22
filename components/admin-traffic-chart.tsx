import { niceMax, type Point, type Series } from "@/lib/traffic";

const dayLabel = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const fullDayLabel = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const monthLabel = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const count = (value: number) => value.toLocaleString("en-US");

function label(point: Point, unit: Series["unit"], long = false) {
  if (unit === "month") return monthLabel.format(new Date(`${point.key}-01T00:00:00Z`));
  return (long ? fullDayLabel : dayLabel).format(new Date(`${point.key}T00:00:00Z`));
}

/**
 * Columns per day or month: views in the back, visitors (never more than
 * views) in front. Server-rendered, with a native tooltip per column and the
 * same numbers as a table.
 */
export function AdminTrafficChart({ series }: { series: Series }) {
  const { unit, points } = series;
  const max = niceMax(Math.max(0, ...points.map((point) => point.views)));
  const height = (value: number) => ({
    height: `${(value / max) * 100}%`,
    // A single view must not vanish next to a busy day.
    minHeight: value > 0 ? 2 : 0,
  });
  const middle = Math.floor((points.length - 1) / 2);
  const ticks = [...new Set([0, middle, points.length - 1])];
  const title = `Visitors and page views per ${unit}`;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 className="text-xl font-semibold">{title}</h2>
        <ul className="flex gap-4 text-sm text-ink-mute">
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="size-3 bg-ink" />
            Visitors
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="size-3 bg-ink-faint" />
            Page views
          </li>
        </ul>
      </div>

      <div
        role="img"
        aria-label={`${title}. The numbers are listed in the table below.`}
        className="flex gap-3 text-xs text-ink-mute tabular-nums"
      >
        <div className="flex h-56 flex-col justify-between text-right">
          <span className="-translate-y-1/2">{count(max)}</span>
          <span>{count(max / 2)}</span>
          <span className="translate-y-1/2">0</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-56">
            <div className="absolute inset-x-0 top-0 border-t border-line" />
            <div className="absolute inset-x-0 top-1/2 border-t border-line" />
            <div className="absolute inset-x-0 bottom-0 border-t border-line-strong" />
            <div
              className={`relative flex h-full ${points.length > 45 ? "gap-px" : "gap-0.5"}`}
            >
              {points.map((point) => (
                <div
                  key={point.key}
                  title={`${label(point, unit, true)}: ${count(point.visitors)} visitors, ${count(point.views)} page views`}
                  className="flex h-full min-w-0 flex-1 justify-center hover:bg-surface"
                >
                  <div className="relative h-full w-full max-w-6">
                    <div
                      className="absolute inset-x-0 bottom-0 rounded-t-[4px] bg-ink-faint"
                      style={height(point.views)}
                    />
                    <div
                      className="absolute inset-x-0 bottom-0 rounded-t-[4px] bg-ink"
                      style={height(point.visitors)}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-2 flex justify-between whitespace-nowrap">
            {ticks.map((index) => (
              <span key={index} className={ticks.length === 1 ? "mx-auto" : undefined}>
                {label(points[index], unit)}
              </span>
            ))}
          </div>
        </div>
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-ink-mute">Show as table</summary>
        <div
          tabIndex={0}
          role="region"
          aria-label={`${title}, table`}
          className="mt-3 max-h-80 overflow-auto"
        >
          <table className="w-full max-w-md text-left">
            <caption className="sr-only">{title}</caption>
            <thead className="border-b border-line text-ink-mute">
              <tr>
                <th className="py-2 pr-4 font-medium">{unit === "day" ? "Day" : "Month"}</th>
                <th className="py-2 pr-4 text-right font-medium">Visitors</th>
                <th className="py-2 text-right font-medium">Page views</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.key} className="border-b border-line">
                  <td className="py-2 pr-4">{label(point, unit, true)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{count(point.visitors)}</td>
                  <td className="py-2 text-right tabular-nums">{count(point.views)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
