import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TestLabel } from "@/components/admin-test-label";
import { priceText } from "@/components/price-text";
import { requireAdmin } from "@/lib/admin";
import { targetHistoryHref } from "@/lib/audit-rules";
import { isAnonymizedEmail } from "@/lib/customer-rules";
import { getCustomer } from "@/lib/customers";
import { statusLabels } from "@/lib/order-status";
import { CustomerActions } from "./customer-actions";

export const metadata: Metadata = {
  title: "Admin · Customer",
  robots: { index: false, follow: false },
};

const dateTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

const idPattern = /^[A-Za-z0-9_-]{1,64}$/;

export default async function AdminCustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAdmin();
  const { id } = await params;
  const customer = idPattern.test(id) ? await getCustomer(id) : null;
  if (!customer) notFound();
  const { user, sessions, orders, hasPassword } = customer;
  const anonymized = isAnonymizedEmail(user.email, user.id);

  const profile: [string, string][] = [
    ["Email", user.email],
    ["Name", user.name || "—"],
    ["Email verified", user.emailVerified ? "Yes" : "No"],
    [
      "Banned",
      user.banned
        ? `Yes${user.banReason ? `: ${user.banReason}` : ""}`
        : "No",
    ],
    ["Role", user.role],
    ["Created", dateTime.format(user.createdAt)],
    ["ID", user.id],
  ];

  return (
    <main className="space-y-10">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">
          &gt; admin /{" "}
          <Link href="/admin/customers" className="underline">
            customers
          </Link>
        </p>
        <h1 className="break-all">{user.email}</h1>
        {anonymized && (
          <p className="text-ink-mute">This account has been anonymized.</p>
        )}
        <p className="text-sm">
          <Link href={targetHistoryHref("user", user.id)} className="inline-block py-1 underline">
            Audit log of this account
          </Link>
        </p>
      </header>

      <section aria-labelledby="profile-title" className="space-y-4">
        <h2 id="profile-title" className="text-xl font-semibold">
          Profile
        </h2>
        <dl className="grid max-w-2xl grid-cols-[max-content_1fr] gap-x-8 gap-y-2 text-sm">
          {profile.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-ink-mute">{label}</dt>
              <dd className="break-all">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <CustomerActions
        id={user.id}
        email={user.email}
        emailVerified={user.emailVerified}
        hasPassword={hasPassword}
        banned={user.banned}
        anonymized={anonymized}
        protectedAccount={user.role === "admin" || user.id === session.user.id}
      />

      <section aria-labelledby="orders-title" className="space-y-4">
        <h2 id="orders-title" className="text-xl font-semibold">
          Orders
        </h2>
        {orders.length === 0 ? (
          <p className="text-ink-mute">No orders.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-ink-mute">
                <tr>
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 pr-4 font-medium">Order</th>
                  <th className="py-2 pr-4 font-medium">Items</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id} className="border-b border-line">
                    <td className="py-3 pr-4 whitespace-nowrap">
                      {dateTime.format(order.createdAt)}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs">
                      <Link
                        href={`/admin/orders/${order.id}`}
                        className="underline"
                      >
                        {order.id}
                      </Link>
                      <TestLabel sessionId={order.stripeSessionId} />
                      {!order.userId && (
                        <span className="ml-2 font-sans text-ink-mute">
                          guest
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {order.items
                        .map((item) => item.name ?? `${item.scene}/${item.package}`)
                        .join(", ")}
                    </td>
                    <td className="py-3 pr-4">{statusLabels[order.status]}</td>
                    <td className="py-3 text-right tabular-nums">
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
      </section>

      <section aria-labelledby="sessions-title" className="space-y-4">
        <h2 id="sessions-title" className="text-xl font-semibold">
          Sessions
        </h2>
        {sessions.length === 0 ? (
          <p className="text-ink-mute">No active sessions.</p>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Session list"
            className="overflow-x-auto"
          >
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line text-ink-mute">
                <tr>
                  <th className="py-2 pr-4 font-medium">Started</th>
                  <th className="py-2 pr-4 font-medium">Expires</th>
                  <th className="py-2 pr-4 font-medium">IP</th>
                  <th className="py-2 font-medium">Browser</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((item) => (
                  <tr key={item.id} className="border-b border-line">
                    <td className="py-3 pr-4 whitespace-nowrap">
                      {dateTime.format(item.createdAt)}
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      {dateTime.format(item.expiresAt)}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs">
                      {item.ipAddress ?? "—"}
                    </td>
                    <td className="py-3 break-all text-ink-mute">
                      {item.userAgent ?? "—"}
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
