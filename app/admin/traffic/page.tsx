import type { Metadata } from "next";
import Link from "next/link";
import { AdminPeriodFilter } from "@/components/admin-period-filter";
import { AdminTrafficChannels } from "@/components/admin-traffic-channels";
import { AdminTrafficChart } from "@/components/admin-traffic-chart";
import { requireAdmin } from "@/lib/admin";
import { parsePeriod } from "@/lib/report-period";
import { loadSettings } from "@/lib/settings";
import { berlinDayOf, buildSeries, labelPath, ratio } from "@/lib/traffic";
import { loadTraffic } from "@/lib/traffic-data";

export const metadata: Metadata = {
  title: "Admin · Traffic",
  robots: { index: false, follow: false },
};

const count = (value: number) => value.toLocaleString("en-US");
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  maximumFractionDigits: 1,
});

function format(value: number | null, formatter: Intl.NumberFormat) {
  return value === null ? "–" : formatter.format(value);
}

export default async function AdminTrafficPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  await requireAdmin();

  const period = parsePeriod(await searchParams);
  const [traffic, settings] = await Promise.all([loadTraffic(period), loadSettings()]);
  const series = buildSeries(traffic.days, period.fromDay, period.toDay, berlinDayOf(new Date()));

  const stats = [
    ["Visitors", count(traffic.visitors)],
    ["Page views", count(traffic.views)],
    ["Views per visitor", format(ratio(traffic.views, traffic.visitors), decimal)],
    ["Orders per visitor", format(ratio(traffic.orders, traffic.visitors), percent)],
  ];

  return (
    <main className="space-y-10">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Traffic</h1>
        <p className="text-ink-mute">
          Visitors are counted per day and added up, so someone who returns on another day
          counts again.
        </p>
      </header>

      <AdminPeriodFilter basePath="/admin/traffic" period={period} />

      {traffic.views === 0 ? (
        <p className="rounded-md bg-surface p-6 text-ink-mute">No page views in this period.</p>
      ) : (
        <>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stats.map(([label, value]) => (
              <div key={label} className="rounded-md bg-surface p-6">
                <dt className="text-sm text-ink-mute">{label}</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <AdminTrafficChart series={series} />

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">Most viewed products</h2>
            {traffic.products.length === 0 ? (
              <p className="text-ink-mute">No product views in this period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-line text-ink-mute">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Product</th>
                      <th className="py-2 pr-4 text-right font-medium">Views</th>
                      <th className="py-2 pr-4 text-right font-medium">Visitors</th>
                      <th className="py-2 text-right font-medium">Sold</th>
                    </tr>
                  </thead>
                  <tbody>
                    {traffic.products.map((product) => (
                      <tr key={product.slug} className="border-b border-line">
                        <td className="py-3 pr-4">
                          <Link href={`/product/${product.slug}`} className="underline">
                            {product.name ?? product.slug}
                          </Link>
                        </td>
                        <td className="py-3 pr-4 text-right tabular-nums">{count(product.views)}</td>
                        <td className="py-3 pr-4 text-right tabular-nums">
                          {count(product.visitors)}
                        </td>
                        <td className="py-3 text-right tabular-nums">{count(product.sold)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="text-xl font-semibold">Most viewed pages</h2>
            <div
              tabIndex={0}
              role="region"
              aria-label="Most viewed pages"
              className="overflow-x-auto"
            >
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line text-ink-mute">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Page</th>
                    <th className="py-2 pr-4 text-right font-medium">Views</th>
                    <th className="py-2 text-right font-medium">Visitors</th>
                  </tr>
                </thead>
                <tbody>
                  {traffic.pages.map((page) => (
                    <tr key={page.path} className="border-b border-line">
                      <td className="py-3 pr-4 break-all">{labelPath(page.path)}</td>
                      <td className="py-3 pr-4 text-right tabular-nums">{count(page.views)}</td>
                      <td className="py-3 text-right tabular-nums">{count(page.visitors)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <AdminTrafficChannels
        traffic={traffic}
        unit={series.unit}
        countsPurchases={settings.campaignPurchases}
      />
    </main>
  );
}
