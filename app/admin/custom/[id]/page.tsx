import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AdminPanel } from "@/components/admin-panel";
import { TestLabel } from "@/components/admin-test-label";
import { priceText } from "@/components/price-text";
import { requireAdmin } from "@/lib/admin";
import { chatForShop, detailForShop } from "@/lib/custom-chat";
import {
  customStatusLabels,
  motifs,
  screens,
} from "@/lib/custom-order-rules";
import { countryLabel } from "@/lib/order-admin-rules";
import { statusLabel } from "@/lib/order-status";
import { AdminChat } from "./admin-chat";

export const metadata: Metadata = { title: "Admin · Custom order" };

const dateTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});

type Row = [string, ReactNode];

/** Rows that are false, empty or null are left out. */
function Facts({ rows }: { rows: (Row | false | null | "" | 0 | undefined)[] }) {
  return (
    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-1 text-sm">
      {rows.filter((row): row is Row => Boolean(row)).map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-ink-mute">{label}</dt>
          <dd className="min-w-0 wrap-anywhere">{value}</dd>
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
  const [view, order] = await Promise.all([chatForShop(id), detailForShop(id)]);
  if (!view || !order) notFound();
  const { customer, user, order: payment } = order;

  return (
    <main className="@container space-y-8">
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

      <div className="grid items-start gap-8 @3xl:grid-cols-[minmax(0,1fr)_18rem] @5xl:grid-cols-[minmax(0,48rem)_minmax(0,24rem)]">
        {/* First in the source, so a phone shows it above the chat. */}
        <div className="min-w-0 space-y-4 @3xl:col-start-2 @3xl:row-start-1">
          <AdminPanel id="customer-title" title="Customer">
            <Facts
              rows={[
                ["Name", customer.name],
                user &&
                  customer.email && [
                    "Email",
                    <Link
                      key="email"
                      href={`/admin/customers/${user.id}`}
                      className="underline"
                    >
                      {customer.email}
                    </Link>,
                  ],
                user && ["Email verified", user.emailVerified ? "Yes" : "No"],
                user && ["Customer since", date.format(user.createdAt)],
                user?.banned && ["Banned", "Yes"],
                ["Country", countryLabel(payment?.country ?? null)],
                order.orderCount !== null && ["Orders", order.orderCount],
                order.customOrderCount !== null && [
                  "Custom orders",
                  order.customOrderCount,
                ],
              ]}
            />
            {/* An anonymized account still has its page. */}
            {user && !customer.email && (
              <p className="text-sm">
                <Link
                  href={`/admin/customers/${user.id}`}
                  className="underline"
                >
                  Customer page
                </Link>
              </p>
            )}
          </AdminPanel>
          <AdminPanel id="wish-title" title="What they want">
            <p className="wrap-anywhere whitespace-pre-wrap">
              {order.description || "Description removed."}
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
              ]}
            />
          </AdminPanel>
          <AdminPanel id="payment-title" title="Order and payment">
            {payment ? (
              <Facts
                rows={[
                  [
                    "Order",
                    <Link
                      key="order"
                      href={`/admin/orders/${payment.id}`}
                      className="underline"
                    >
                      {payment.id}
                    </Link>,
                  ],
                  ["Total", priceText(payment.total)],
                  ["Payment", statusLabel(payment)],
                  payment.refundedAmount > 0 && [
                    "Refunded",
                    priceText(payment.refundedAmount),
                  ],
                  ["Ordered", dateTime.format(payment.createdAt)],
                  ["Consent given", dateTime.format(payment.consentAt)],
                  ["Work", customStatusLabels[order.status]],
                  order.deliveredAt && [
                    "Done",
                    dateTime.format(order.deliveredAt),
                  ],
                ]}
              />
            ) : (
              <p className="text-sm">No order.</p>
            )}
          </AdminPanel>
        </div>
        <div className="min-w-0 @3xl:col-start-1 @3xl:row-start-1">
          <AdminChat id={order.id} initial={view} />
        </div>
      </div>
    </main>
  );
}
