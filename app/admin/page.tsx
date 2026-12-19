import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { priceText } from "@/components/price-text";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

const date = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

const statusLabels = {
  PAID: "Bezahlt",
  PENDING: "Ausstehend",
  REFUNDED: "Erstattet",
} as const;

export default async function AdminPage() {
  await requireAdmin();

  const [users, paid, revenue, orders] = await Promise.all([
    prisma.user.count({ where: { role: "user" } }),
    prisma.order.count({ where: { status: "PAID" } }),
    prisma.order.aggregate({ where: { status: "PAID" }, _sum: { total: true } }),
    prisma.order.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { items: true },
    }),
  ]);

  const stats = [
    ["Kunden", String(users)],
    ["Bezahlte Bestellungen", String(paid)],
    ["Umsatz (brutto)", priceText(revenue._sum.total ?? 0)],
  ];

  return (
    <main className="wrap space-y-10 py-12 md:py-16">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Übersicht</h1>
      </header>

      <dl className="grid gap-4 sm:grid-cols-3">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-md bg-surface p-6">
            <dt className="text-sm text-ink-mute">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Letzte Bestellungen</h2>
        {orders.length === 0 ? (
          <p className="text-ink-mute">Noch keine Bestellungen.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-ink-mute">
                <tr>
                  <th className="py-2 pr-4 font-medium">Datum</th>
                  <th className="py-2 pr-4 font-medium">E-Mail</th>
                  <th className="py-2 pr-4 font-medium">Positionen</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 text-right font-medium">Summe</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} className="border-b border-line">
                    <td className="py-3 pr-4 whitespace-nowrap">
                      {date.format(order.createdAt)}
                    </td>
                    <td className="py-3 pr-4">{order.email}</td>
                    <td className="py-3 pr-4 font-mono text-xs">
                      {order.items
                        .map((item) => `${item.scene}/${item.package}`)
                        .join(", ")}
                    </td>
                    <td className="py-3 pr-4">{statusLabels[order.status]}</td>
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
