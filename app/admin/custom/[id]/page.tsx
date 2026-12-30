import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AdminPanel } from "@/components/admin-panel";
import { TestLabel } from "@/components/admin-test-label";
import { priceText } from "@/components/price-text";
import { requireAdmin } from "@/lib/admin";
import { chatForShop } from "@/lib/custom-chat";
import { motifs, screens } from "@/lib/custom-order-rules";
import { prisma } from "@/lib/db";
import { statusLabel } from "@/lib/order-status";
import { AdminChat } from "./admin-chat";

export const metadata: Metadata = { title: "Admin · Custom order" };

const dateTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-ink-mute">{label}</dt>
          <dd className="min-w-0 break-all">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function AdminCustomOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const view = await chatForShop(id);
  if (!view) notFound();
  const order = await prisma.customOrder.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, email: true } },
      order: {
        select: {
          id: true,
          status: true,
          paymentFailedAt: true,
          stripeSessionId: true,
        },
      },
    },
  });
  if (!order) notFound();
  const payment = order.order;

  return (
    <main className="space-y-8">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">
          &gt; admin /{" "}
          <Link href="/admin/custom" className="underline">
            custom orders
          </Link>
        </p>
        <h1 className="break-words">
          Custom order
          {payment && <TestLabel sessionId={payment.stripeSessionId} />}
        </h1>
      </header>

      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,48rem)_minmax(0,24rem)]">
        <div className="min-w-0 space-y-4 xl:col-start-2 xl:row-start-1">
          <AdminPanel id="brief-title" title="Brief">
            <p className="break-words whitespace-pre-wrap">
              {order.description || "Removed."}
            </p>
            <Facts
              rows={[
                [
                  "Motif",
                  motifs.find(({ value }) => value === order.motif)?.label,
                ],
                [
                  "Screen",
                  screens.find(({ value }) => value === order.screen)?.label,
                ],
                ["Price", priceText(order.priceCents)],
              ]}
            />
          </AdminPanel>
          <AdminPanel id="order-title" title="Customer and order">
            <Facts
              rows={[
                [
                  "Customer",
                  order.user ? (
                    <Link
                      href={`/admin/customers/${order.user.id}`}
                      className="underline"
                    >
                      {order.user.email}
                    </Link>
                  ) : (
                    "Deleted account"
                  ),
                ],
                [
                  "Order",
                  payment ? (
                    <Link
                      href={`/admin/orders/${payment.id}`}
                      className="underline"
                    >
                      {payment.id}
                    </Link>
                  ) : (
                    "—"
                  ),
                ],
                ["Payment", payment ? statusLabel(payment) : "—"],
                ["Created", dateTime.format(order.createdAt)],
              ]}
            />
          </AdminPanel>
          <AdminPanel id="delivery-title" title="Delivery">
            <p className="text-sm text-ink-mute">
              {order.deliveredAt
                ? `Delivered ${dateTime.format(order.deliveredAt)}.`
                : "The files cannot be delivered from here yet."}
            </p>
          </AdminPanel>
        </div>
        <div className="min-w-0 xl:col-start-1 xl:row-start-1">
          <AdminChat id={order.id} initial={view} />
        </div>
      </div>
    </main>
  );
}
