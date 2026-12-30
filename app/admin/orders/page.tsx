import type { Metadata } from "next";
import Link from "next/link";
import { awaitsDelivery, customItemName } from "@/lib/custom-order-rules";
import { TestLabel } from "@/components/admin-test-label";
import { priceText } from "@/components/price-text";
import { requireAdmin } from "@/lib/admin";
import { listOrders } from "@/lib/order-admin";
import {
  countryLabel,
  isFiltered,
  orderListHref,
  parseOrderFilter,
  unknownCountry,
  type OrderParams,
} from "@/lib/order-admin-rules";
import { statusLabel, statusLabels } from "@/lib/order-status";

export const metadata: Metadata = {
  title: "Admin · Orders",
  robots: { index: false, follow: false },
};

const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<OrderParams>;
}) {
  await requireAdmin();
  const { filter, page: requested } = parseOrderFilter(await searchParams);
  const { orders, total, page, pages, unsent, countries } = await listOrders(
    filter,
    requested,
  );
  const filtered = isFiltered(filter);
  // A selected country without orders must stay visible in the select.
  const options =
    filter.country &&
    filter.country !== unknownCountry &&
    !countries.includes(filter.country)
      ? [...countries, filter.country]
      : countries;

  return (
    <main className="space-y-8">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
        <h1>Orders</h1>
        <p className="text-ink-mute">
          {total} {total === 1 ? "order" : "orders"}
          {filtered && " matching the filter"}
        </p>
      </header>

      {unsent > 0 && (
        <p className="rounded-md bg-surface p-4 text-sm">
          {unsent} paid {unsent === 1 ? "order has" : "orders have"} no sent
          mail.{" "}
          <Link href="/admin/orders?mail=unsent" className="font-medium underline">
            Show {unsent === 1 ? "it" : "them"}
          </Link>
        </p>
      )}

      {/* The key resets the fields when a link changes the filter. */}
      <form
        key={orderListHref(filter, 1)}
        role="search"
        action="/admin/orders"
        className="flex flex-wrap items-end gap-3"
      >
        <label className="form-label w-full max-w-xl space-y-1">
          Search
          <input
            className="field"
            type="search"
            name="q"
            defaultValue={filter.q}
            placeholder="Email, order or payment id"
            maxLength={100}
          />
        </label>
        <div className="flex w-full flex-wrap items-end gap-3">
          <label className="form-label space-y-1">
            Status
            <select
              name="status"
              defaultValue={filter.status ?? ""}
              className="field w-48"
            >
              <option value="">All statuses</option>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {value === "PENDING" ? "Payment pending or failed" : label}
                </option>
              ))}
            </select>
          </label>
          <label className="form-label space-y-1">
            Country
            <select
              name="country"
              defaultValue={filter.country ?? ""}
              className="field w-48"
            >
              <option value="">All countries</option>
              {options.map((code) => (
                <option key={code} value={code}>
                  {countryLabel(code)}
                </option>
              ))}
              <option value={unknownCountry}>Unknown</option>
            </select>
          </label>
          <label className="form-label space-y-1">
            From
            <input
              type="date"
              name="from"
              defaultValue={filter.from ?? ""}
              className="field w-44"
            />
          </label>
          <label className="form-label space-y-1">
            To
            <input
              type="date"
              name="to"
              defaultValue={filter.to ?? ""}
              className="field w-44"
            />
          </label>
          <label className="flex h-11 items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              name="mail"
              value="unsent"
              defaultChecked={filter.mail === "unsent"}
              className="size-4 accent-action"
            />
            Mail not sent
          </label>
          <button className="btn">Filter</button>
          {filtered && (
            <Link href="/admin/orders" className="btn-secondary">
              Clear
            </Link>
          )}
        </div>
      </form>

      {orders.length === 0 ? (
        <p className="text-ink-mute">No orders found.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-ink-mute">
              <tr>
                <th className="py-2 pr-4 font-medium">Date</th>
                <th className="py-2 pr-4 font-medium">Order</th>
                <th className="py-2 pr-4 font-medium">Email</th>
                <th className="py-2 pr-4 font-medium">Items</th>
                <th className="py-2 pr-4 font-medium">Country</th>
                <th className="py-2 pr-4 font-medium">Mail</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id} className="border-b border-line align-top">
                  <td className="py-3 pr-4 whitespace-nowrap">
                    {date.format(order.createdAt)}
                  </td>
                  <td className="py-3 pr-4 font-mono text-xs">
                    <Link
                      href={`/admin/orders/${order.id}`}
                      className="underline"
                    >
                      {order.id}
                    </Link>
                    <TestLabel sessionId={order.stripeSessionId} />
                  </td>
                  <td className="min-w-56 py-3 pr-4 break-all">{order.email}</td>
                  <td className="min-w-32 py-3 pr-4">
                    {order.customOrder ? (
                      <Link
                        href={`/admin/custom/${order.customOrder.id}`}
                        className="underline"
                      >
                        {customItemName}
                      </Link>
                    ) : (
                      order.items
                        .map(
                          (item) =>
                            item.name ?? `${item.scene}/${item.package}`,
                        )
                        .join(", ")
                    )}
                  </td>
                  <td className="py-3 pr-4">{countryLabel(order.country)}</td>
                  <td className="py-3 pr-4 whitespace-nowrap">
                    {order.mailedAt
                      ? "Sent"
                      : awaitsDelivery(
                            order.customOrder,
                            order.items.map((item) => item.scene),
                          )
                        ? "With delivery"
                        : "Not sent"}
                  </td>
                  <td className="py-3 pr-4">{statusLabel(order)}</td>
                  <td className="py-3 text-right whitespace-nowrap tabular-nums">
                    {priceText(order.total)}
                    {order.refundedAmount > 0 && (
                      <span className="block text-ink-mute">
                        −{priceText(order.refundedAmount)} refunded
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
          {page > 1 ? (
            <Link href={orderListHref(filter, page - 1)} className="btn-secondary">
              Previous
            </Link>
          ) : (
            <span className="text-ink-faint">Previous</span>
          )}
          <span className="text-ink-mute">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={orderListHref(filter, page + 1)} className="btn-secondary">
              Next
            </Link>
          ) : (
            <span className="text-ink-faint">Next</span>
          )}
        </nav>
      )}
    </main>
  );
}
