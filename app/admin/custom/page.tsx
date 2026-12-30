import type { Metadata } from "next";
import Link from "next/link";
import { TestLabel } from "@/components/admin-test-label";
import { priceText } from "@/components/price-text";
import { requireAdmin } from "@/lib/admin";
import { listForShop } from "@/lib/custom-chat";
import {
  customStatusLabels,
  motifs,
  screens,
} from "@/lib/custom-order-rules";
import { parsePage } from "@/lib/customer-rules";
import { statusLabel } from "@/lib/order-status";

export const metadata: Metadata = { title: "Admin · Custom orders" };

const pageSize = 50;

const dateTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

const href = (page: number) =>
  page > 1 ? `/admin/custom?page=${page}` : "/admin/custom";

export default async function AdminCustomOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const orders = await listForShop();
  const pages = Math.max(1, Math.ceil(orders.length / pageSize));
  const page = Math.min(parsePage(params.page), pages);
  const shown = orders.slice((page - 1) * pageSize, page * pageSize);

  return (
    <main className="@container space-y-8">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Custom orders</h1>
        <p className="text-ink-mute">
          {orders.length} {orders.length === 1 ? "order" : "orders"}, unread
          first.
        </p>
      </header>

      {shown.length === 0 ? (
        <p className="text-ink-mute">No custom orders.</p>
      ) : (
        <ul className="border-t border-line text-sm">
          {shown.map((order) => {
            const last = order.messages[0];
            const payment = order.order;
            return (
              <li
                key={order.id}
                className="relative grid gap-x-6 gap-y-3 border-b border-line py-4 wrap-anywhere hover:bg-surface @md:grid-cols-2 @4xl:grid-cols-[repeat(4,minmax(0,1fr))_max-content]"
              >
                <div className="min-w-0">
                  <p className="font-medium">{order.customer.name}</p>
                  {order.customer.email && <p>{order.customer.email}</p>}
                  <p className="text-ink-mute">
                    Ordered {dateTime.format(order.createdAt)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="line-clamp-2">
                    {order.description || "Description removed."}
                  </p>
                  <p className="text-ink-mute">
                    {motifs.find(({ value }) => value === order.motif)?.label}
                    {" · "}
                    {screens.find(({ value }) => value === order.screen)?.label}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="font-medium">
                    {customStatusLabels[order.status]}
                  </p>
                  <p className="text-ink-mute">
                    {payment ? statusLabel(payment) : "Not paid"} ·{" "}
                    {priceText(order.priceCents)}
                    {payment && (
                      <TestLabel sessionId={payment.stripeSessionId} />
                    )}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="line-clamp-2">
                    {last
                      ? `${last.author === "SHOP" ? "You" : "Customer"}: ${last.body || "Files"}`
                      : "No messages yet."}
                  </p>
                  {last && (
                    <p className="text-ink-mute">
                      {dateTime.format(last.createdAt)}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3 @md:col-span-2 @4xl:col-span-1 @4xl:justify-end">
                  {order.unread && (
                    <span className="rounded-pill bg-action px-2 py-0.5 text-xs font-medium text-on-action">
                      Unread
                    </span>
                  )}
                  {/* Stretched over the row, so a click anywhere opens it. */}
                  <Link
                    href={`/admin/custom/${order.id}`}
                    className="after:absolute after:inset-0 inline-flex min-h-11 items-center font-medium underline"
                  >
                    Open order
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
          {page > 1 && (
            <Link href={href(page - 1)} className="btn-secondary">
              Previous
            </Link>
          )}
          <span className="text-ink-mute">
            Page {page} of {pages}
          </span>
          {page < pages && (
            <Link href={href(page + 1)} className="btn-secondary">
              Next
            </Link>
          )}
        </nav>
      )}
    </main>
  );
}
