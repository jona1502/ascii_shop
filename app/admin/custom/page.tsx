import type { Metadata } from "next";
import Link from "next/link";
import { TestLabel } from "@/components/admin-test-label";
import { requireAdmin } from "@/lib/admin";
import { listForShop, shopFilters, type ShopFilter } from "@/lib/custom-chat";
import { adminStatusLabels, motifs } from "@/lib/custom-order-rules";
import { parsePage } from "@/lib/customer-rules";

export const metadata: Metadata = { title: "Admin · Custom orders" };

const pageSize = 50;

const dateTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

function href(filter: ShopFilter, page: number) {
  const params = new URLSearchParams();
  if (filter !== "open") params.set("filter", filter);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? `/admin/custom?${text}` : "/admin/custom";
}

export default async function AdminCustomOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    filter?: string | string[];
    page?: string | string[];
  }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const filter = Object.hasOwn(shopFilters, String(params.filter))
    ? (params.filter as ShopFilter)
    : "open";
  const orders = await listForShop(filter);
  const pages = Math.max(1, Math.ceil(orders.length / pageSize));
  const page = Math.min(parsePage(params.page), pages);
  const shown = orders.slice((page - 1) * pageSize, page * pageSize);

  return (
    <main className="space-y-8">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Custom orders</h1>
        <p className="text-ink-mute">
          {orders.length} {orders.length === 1 ? "order" : "orders"}, unread
          first.
        </p>
      </header>

      <nav aria-label="Status" className="flex flex-wrap gap-2">
        {Object.entries(shopFilters).map(([value, { label }]) => (
          <Link
            key={value}
            href={href(value as ShopFilter, 1)}
            aria-current={value === filter ? "page" : undefined}
            className={value === filter ? "btn" : "btn-secondary"}
          >
            {label}
          </Link>
        ))}
      </nav>

      {shown.length === 0 ? (
        <p className="text-ink-mute">No custom orders.</p>
      ) : (
        <ul className="border-t border-line text-sm">
          {shown.map((order) => {
            const last = order.messages[0];
            return (
              <li
                key={order.id}
                className="grid gap-x-6 gap-y-1 border-b border-line py-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1.4fr)_10rem] lg:items-start"
              >
                <div className="min-w-0">
                  <p className="font-medium break-all">
                    {order.user?.email ?? "Deleted account"}
                  </p>
                  {order.order && (
                    <p>
                      <Link
                        href={`/admin/orders/${order.order.id}`}
                        className="font-mono text-xs break-all underline"
                      >
                        {order.order.id}
                      </Link>
                      <TestLabel sessionId={order.order.stripeSessionId} />
                    </p>
                  )}
                </div>
                <div>
                  <p>{adminStatusLabels[order.status]}</p>
                  <p className="text-ink-mute">
                    {motifs.find(({ value }) => value === order.motif)?.label}
                    {order.order?.status === "REFUNDED" && " · Refunded"}
                    {order.order?.status === "DISPUTED" && " · Disputed"}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="truncate">
                    {last
                      ? `${last.author === "SHOP" ? "You" : "Customer"}: ${last.body || "Files"}`
                      : "No messages yet."}
                  </p>
                  <p className="text-ink-mute">
                    {dateTime.format(order.lastMessageAt ?? order.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-3 lg:justify-end">
                  {order.unread && (
                    <span className="rounded-pill bg-action px-2 py-0.5 text-xs font-medium text-on-action">
                      Unread
                    </span>
                  )}
                  <Link
                    href={`/admin/custom/${order.id}`}
                    className="inline-flex min-h-11 items-center font-medium underline"
                  >
                    Open chat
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
            <Link href={href(filter, page - 1)} className="btn-secondary">
              Previous
            </Link>
          )}
          <span className="text-ink-mute">
            Page {page} of {pages}
          </span>
          {page < pages && (
            <Link href={href(filter, page + 1)} className="btn-secondary">
              Next
            </Link>
          )}
        </nav>
      )}
    </main>
  );
}
