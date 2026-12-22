import Link from "next/link";
import type { ReactNode } from "react";
import { campaignLabels, campaigns, type Campaign } from "@/lib/campaign-rules";
import { channelTable, type Series } from "@/lib/traffic";
import type { Traffic } from "@/lib/traffic-data";

/** Rows of the product table. */
const TOP = 10;

const count = (value: number) => value.toLocaleString("en-US");
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

const dayLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const monthLabel = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function CountTable({
  title,
  first,
  columns,
  rows,
}: {
  title: string;
  first: string;
  columns: string[];
  rows: { key: string; label: ReactNode; counts: number[] }[];
}) {
  return (
    <div className="space-y-3">
      <h3 className="font-semibold">{title}</h3>
      <div tabIndex={0} role="region" aria-label={title} className="max-h-80 overflow-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{title}</caption>
          <thead className="border-b border-line text-ink-mute">
            <tr>
              <th className="py-2 pr-4 font-medium">{first}</th>
              {columns.map((column) => (
                <th key={column} className="py-2 pl-4 text-right font-medium">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-line">
                <td className="py-3 pr-4">{row.label}</td>
                {row.counts.map((value, index) => (
                  <td key={columns[index]} className="py-3 pl-4 text-right tabular-nums">
                    {count(value)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Visitors and purchases of the campaign links ("?from="). Purchases are shown
 * once counting is switched on or has counted something.
 */
export function AdminTrafficChannels({
  traffic,
  unit,
  countsPurchases,
}: {
  traffic: Traffic;
  unit: Series["unit"];
  countsPurchases: boolean;
}) {
  const byTime = channelTable(traffic.channelDays, unit);
  const byProduct = channelTable(traffic.channelProducts);
  const names = new Map(traffic.channelProducts.map((row) => [row.key, row.name]));
  const showPurchases = countsPurchases || traffic.channelPurchases.length > 0;

  const total = (rows: { channel: string; count: number }[], name: Campaign) =>
    sum(rows.filter((row) => row.channel === name).map((row) => row.count));
  const totals = campaigns
    .map((name) => ({
      key: name,
      label: campaignLabels[name],
      visitors: total(traffic.channelDays, name),
      purchases: total(traffic.channelPurchases, name),
    }))
    .filter((row) => row.visitors > 0 || row.purchases > 0);

  const labels = (channels: Campaign[]) => channels.map((name) => campaignLabels[name]);
  const time = (key: string) =>
    unit === "month"
      ? monthLabel.format(new Date(`${key}-01T00:00:00Z`))
      : dayLabel.format(new Date(`${key}T00:00:00Z`));

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h2 className="text-xl font-semibold">Channels</h2>
        <p className="max-w-[70ch] text-ink-mute">
          Visits through a link with a campaign name, such as <code>/?from=tiktok</code>. All
          other visits are not listed.
          {showPurchases
            ? " Purchases are counted on the day the payment arrives and are not linked to orders; later refunds stay counted."
            : " Purchases per campaign are not counted, see Settings."}
        </p>
      </div>

      {totals.length === 0 ? (
        <p className="text-ink-mute">No campaign visits in this period.</p>
      ) : (
        <>
          <CountTable
            title="Totals per channel"
            first="Channel"
            columns={showPurchases ? ["Visitors", "Purchases"] : ["Visitors"]}
            rows={totals.map((row) => ({
              key: row.key,
              label: row.label,
              counts: showPurchases ? [row.visitors, row.purchases] : [row.visitors],
            }))}
          />
          {byTime.rows.length > 0 && (
            <CountTable
              title={`Visitors per channel and ${unit}`}
              first={unit === "day" ? "Day" : "Month"}
              columns={labels(byTime.channels)}
              rows={byTime.rows.map((row) => ({
                ...row,
                label: <span className="whitespace-nowrap">{time(row.key)}</span>,
              }))}
            />
          )}
          {byProduct.rows.length > 0 && (
            <CountTable
              title="Product visitors per channel"
              first="Product"
              columns={labels(byProduct.channels)}
              rows={byProduct.rows
                .sort((a, b) => sum(b.counts) - sum(a.counts))
                .slice(0, TOP)
                .map((row) => ({
                  ...row,
                  label: (
                    <Link href={`/product/${row.key}`} className="underline">
                      {names.get(row.key) ?? row.key}
                    </Link>
                  ),
                }))}
            />
          )}
        </>
      )}
    </section>
  );
}
