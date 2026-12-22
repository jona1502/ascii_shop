import type { Metadata } from "next";
import { AdminPeriodFilter } from "@/components/admin-period-filter";
import { requireAdmin } from "@/lib/admin";
import { parsePeriod } from "@/lib/report-period";

export const metadata: Metadata = {
  title: "Admin · Exports",
  robots: { index: false, follow: false },
};

const exports = [
  {
    kind: "orders",
    title: "Orders",
    text: "For the tax advisor: date, order id, Stripe payment intent, email, country, net, tax, gross, refunded, currency, status.",
  },
  {
    kind: "oss",
    title: "OSS summary",
    text: "Per country and tax rate: net, tax, gross, refunded, tax refunded, net after refunds and order count. Contains all countries, including DE and non-EU; filter for the OSS return yourself.",
  },
  {
    kind: "items",
    title: "Order items",
    text: "One row per purchased item: scene, package, name, price paid and list price.",
  },
];

export default async function AdminExportsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string }>;
}) {
  await requireAdmin();
  const period = parsePeriod(await searchParams);
  const query = new URLSearchParams(
    period.key === "custom"
      ? { from: period.fromDay, to: period.toDay }
      : { period: period.key },
  ).toString();

  return (
    <main className="space-y-10">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Exports</h1>
        <p className="text-ink-mute">
          CSV, UTF-8 with BOM. Amounts in EUR with a dot and two decimals. Orders without
          stored tax have empty net and tax cells and form the unknown row in the OSS summary. Pending orders are left out, and so are
          test orders once the shop takes live payments. Each download is
          logged.
        </p>
      </header>

      <AdminPeriodFilter basePath="/admin/exports" period={period} />

      <ul className="grid gap-4 md:grid-cols-3">
        {exports.map((item) => (
          <li key={item.kind} className="flex flex-col gap-4 rounded-md bg-surface p-6">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">{item.title}</h2>
              <p className="text-sm text-ink-mute">{item.text}</p>
            </div>
            <a
              href={`/api/admin/exports/${item.kind}?${query}`}
              className="btn-secondary mt-auto"
            >
              Download CSV
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
