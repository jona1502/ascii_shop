import type { Metadata } from "next";
import Link from "next/link";
import { AdminPanel } from "@/components/admin-panel";
import { AdminPeriodFilter } from "@/components/admin-period-filter";
import { TestLabel } from "@/components/admin-test-label";
import { requireAdmin } from "@/lib/admin";
import { countsForShop } from "@/lib/custom-chat";
import { prisma } from "@/lib/db";
import { statusLabel } from "@/lib/order-status";
import { MAX_REPORT_ORDERS, summarize, type Group } from "@/lib/report";
import { loadReportOrders } from "@/lib/report-data";
import { parsePeriod } from "@/lib/report-period";
import { stripeKeyMode } from "@/lib/stripe-mode";
import { priceText } from "@/components/price-text";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

const countryNames = new Intl.DisplayNames("en", { type: "region" });

function countryLabel(code: string | null) {
  if (!code) return "Unknown";
  try {
    return `${countryNames.of(code) ?? code} (${code})`;
  } catch {
    return code;
  }
}

function rateLabel(rate: number | null) {
  return rate === null ? "Unknown" : `${rate}%`;
}

function GroupTable<K>({
  title,
  firstColumn,
  rows,
  label,
}: {
  title: string;
  firstColumn: string;
  rows: Group<K>[];
  label: (key: K) => string;
}) {
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-ink-mute">No orders in this period.</p>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label={title}
          className="overflow-x-auto"
        >
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-ink-mute">
              <tr>
                <th className="py-2 pr-4 font-medium">{firstColumn}</th>
                <th className="py-2 pr-4 text-right font-medium">Orders</th>
                <th className="py-2 pr-4 text-right font-medium">Net</th>
                <th className="py-2 pr-4 text-right font-medium">Tax</th>
                <th className="py-2 text-right font-medium">Gross</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={String(row.key)} className="border-b border-line">
                  <td className="py-3 pr-4">{label(row.key)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">{row.count}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">{priceText(row.net)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">{priceText(row.tax)}</td>
                  <td className="py-3 text-right tabular-nums">{priceText(row.gross)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  await requireAdmin();

  const period = parsePeriod(await searchParams);
  const [{ orders: periodOrders, tooLarge }, orders, customers, custom] = await Promise.all([
    loadReportOrders(period),
    prisma.order.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { items: true },
    }),
    prisma.user.count({ where: { role: "user" } }),
    countsForShop(),
  ]);
  const summary = summarize(periodOrders);

  const stats = [
    ["Gross revenue", priceText(summary.gross)],
    ["Net revenue", priceText(summary.net)],
    ["Tax", priceText(summary.tax)],
    ["Refunds", priceText(summary.refunds)],
    ...(summary.discounts
      ? [["Discounts given", priceText(summary.discounts)]]
      : []),
    ["Net after refunds", priceText(summary.netAfterRefunds)],
    ["Orders", String(summary.orders)],
    ["Customers", String(customers)],
    ["Average order value", priceText(summary.average)],
  ];

  return (
    <main className="space-y-10">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Overview</h1>
      </header>

      {custom.total > 0 && (
        <AdminPanel id="custom-title" title="Custom orders">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
            <dl className="flex flex-wrap gap-x-8 gap-y-2">
              {[
                ["In progress", custom.inProgress],
                ["Unread", custom.unread],
              ].map(([label, value]) => (
                <div key={label} className="flex items-baseline gap-2">
                  <dt className="text-sm text-ink-mute">{label}</dt>
                  <dd className="text-2xl font-semibold tabular-nums">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
            <Link
              href="/admin/custom"
              className="inline-flex min-h-11 items-center text-sm underline"
            >
              Open custom orders
            </Link>
          </div>
        </AdminPanel>
      )}

      <AdminPeriodFilter basePath="/admin" period={period} />
      {stripeKeyMode(process.env.STRIPE_SECRET_KEY) === "live" && (
        <p className="text-sm text-ink-mute">
          Test orders are not counted in these figures.
        </p>
      )}

      {tooLarge && (
        <p className="rounded-md bg-surface p-6 text-ink-mute">
          This period has more than {MAX_REPORT_ORDERS.toLocaleString("en-US")} orders. Period
          too large, narrow it.
        </p>
      )}

      {!tooLarge && (
        <>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-md bg-surface p-6">
            <dt className="text-sm text-ink-mute">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {summary.unknownTaxOrders > 0 && (
        <p className="text-sm text-ink-mute">
          {summary.unknownTaxOrders} order{summary.unknownTaxOrders === 1 ? "" : "s"} with
          unknown tax: included in gross, left out of net and tax.
        </p>
      )}

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Top scenes</h2>
        {summary.scenes.length === 0 ? (
          <p className="text-ink-mute">No sales in this period.</p>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Top scenes"
            className="overflow-x-auto"
          >
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-ink-mute">
                <tr>
                  <th className="py-2 pr-4 font-medium">Scene</th>
                  <th className="py-2 pr-4 text-right font-medium">Sold</th>
                  <th className="py-2 text-right font-medium">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {summary.scenes.slice(0, 10).map((scene) => (
                  <tr key={scene.scene} className="border-b border-line">
                    <td className="py-3 pr-4 font-mono text-xs">{scene.scene}</td>
                    <td className="py-3 pr-4 text-right tabular-nums">{scene.count}</td>
                    <td className="py-3 text-right tabular-nums">{priceText(scene.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <GroupTable title="Revenue by country" firstColumn="Country" rows={summary.byCountry} label={countryLabel} />
      <GroupTable title="Revenue by tax rate" firstColumn="Rate" rows={summary.byRate} label={rateLabel} />
        </>
      )}

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Recent orders</h2>
        {orders.length === 0 ? (
          <p className="text-ink-mute">No orders yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-ink-mute">
                <tr>
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 pr-4 font-medium">Order</th>
                  <th className="py-2 pr-4 font-medium">Email</th>
                  <th className="py-2 pr-4 font-medium">Items</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} className="border-b border-line">
                    <td className="min-w-28 py-3 pr-4">
                      {date.format(order.createdAt)}
                    </td>
                    <td className="min-w-28 py-3 pr-4 font-mono text-xs wrap-anywhere">
                      <Link
                        href={`/admin/orders/${order.id}`}
                        className="underline"
                      >
                        {order.id}
                      </Link>
                      <TestLabel sessionId={order.stripeSessionId} />
                    </td>
                    <td className="min-w-40 py-3 pr-4 break-all">{order.email}</td>
                    <td className="min-w-32 py-3 pr-4 font-mono text-xs wrap-anywhere">
                      {order.items
                        .map((item) => `${item.scene}/${item.package}`)
                        .join(", ")}
                    </td>
                    <td className="py-3 pr-4">{statusLabel(order)}</td>
                    <td className="py-3 text-right tabular-nums">
                      {priceText(order.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
