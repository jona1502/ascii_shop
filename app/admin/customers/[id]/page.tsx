import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { TestLabel } from "@/components/admin-test-label";
import { priceText } from "@/components/price-text";
import { requireAdmin } from "@/lib/admin";
import { browserName } from "@/lib/admin-session-rules";
import { targetHistoryHref } from "@/lib/audit-rules";
import { customerFigures, isAnonymizedEmail } from "@/lib/customer-rules";
import { getCustomer } from "@/lib/customers";
import { statusLabel } from "@/lib/order-status";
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

const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});

const idPattern = /^[A-Za-z0-9_-]{1,64}$/;

const panel = "min-w-0 rounded-md border border-line p-4";

function Panel({
  id,
  title,
  className = "",
  children,
}: {
  id: string;
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={`${panel} space-y-3 ${className}`}>
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A table that scrolls on its own, so long lists do not stretch the page. */
function ScrollTable({
  label,
  head,
  children,
}: {
  label: string;
  head: [string, string?][];
  children: ReactNode;
}) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={label}
      className="max-h-128 overflow-auto"
    >
      {/* Separate borders, so the line stays with the sticky head. */}
      <table className="w-full border-separate border-spacing-0 text-left text-sm [&_td]:border-b [&_td]:border-line [&_td]:py-2 [&_td]:align-top">
        <thead className="text-ink-mute">
          <tr>
            {head.map(([title, className = ""]) => (
              <th
                key={title}
                className={`sticky top-0 border-b border-line bg-canvas py-2 pr-4 font-medium last:pr-0 ${className}`}
              >
                {title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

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

  const figures = customerFigures(user.id, orders, process.env);

  const badges = [
    user.emailVerified ? "Verified" : "Not verified",
    ...(user.banned ? ["Banned"] : []),
    ...(user.role === "admin" ? ["Admin"] : []),
    ...(anonymized ? ["Anonymized"] : []),
  ];

  const stats: [string, ReactNode][] = [
    ["Orders", figures.orders],
    ["Total spent", priceText(figures.spent)],
    ["Last order", figures.lastOrder ? date.format(figures.lastOrder) : "—"],
    ["Customer since", date.format(user.createdAt)],
  ];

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
    <main className="@container space-y-6">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">
          &gt; admin /{" "}
          <Link href="/admin/customers" className="underline">
            customers
          </Link>
        </p>
        <h1 className="break-all">{user.email}</h1>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <ul aria-label="Account status" className="flex flex-wrap gap-2">
            {badges.map((badge) => (
              <li
                key={badge}
                className="rounded-sm border border-line px-2 py-0.5 text-xs font-medium text-ink-mute"
              >
                {badge}
              </li>
            ))}
          </ul>
          <p className="text-sm">
            <Link
              href={targetHistoryHref("user", user.id)}
              className="inline-block py-1 underline"
            >
              Audit log of this account
            </Link>
          </p>
        </div>
        {anonymized && (
          <p className="text-ink-mute">This account has been anonymized.</p>
        )}
      </header>

      <div className="space-y-2">
        <dl className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
          {stats.map(([label, value]) => (
            <div key={label} className="rounded-md bg-surface px-4 py-3">
              <dt className="text-sm text-ink-mute">{label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {figures.uncounted > 0 && (
          <p className="text-sm text-ink-mute">
            Not in these figures: {figures.uncounted} listed{" "}
            {figures.uncounted === 1 ? "order" : "orders"} (unpaid, test or
            guest), as in the customer list.
          </p>
        )}
      </div>

      {/* Three columns: profile and actions stack left of the orders. */}
      <div className="grid items-start gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3 @5xl:grid-rows-[auto_1fr_auto]">
        <Panel id="profile-title" title="Profile">
          <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
            {profile.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-ink-mute">{label}</dt>
                <dd className="wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>

        {/* Its heading matches the other panels. */}
        <div className={`${panel} [&_h2]:text-lg @5xl:col-start-1`}>
          <CustomerActions
            id={user.id}
            email={user.email}
            emailVerified={user.emailVerified}
            hasPassword={hasPassword}
            banned={user.banned}
            anonymized={anonymized}
            protectedAccount={
              user.role === "admin" || user.id === session.user.id
            }
          />
        </div>

        <Panel
          id="orders-title"
          title="Orders"
          className="@2xl:col-span-2 @5xl:col-start-2 @5xl:row-span-2 @5xl:row-start-1"
        >
          {orders.length === 0 ? (
            <p className="text-ink-mute">No orders.</p>
          ) : (
            <ScrollTable
              label="Order list"
              // On a phone the status moves below the items.
              head={[
                ["Order"],
                ["Items"],
                ["Status", "@max-lg:hidden"],
                ["Total", "text-right"],
              ]}
            >
              {orders.map((order) => (
                <tr key={order.id}>
                  <td className="pr-4">
                    <Link
                      href={`/admin/orders/${order.id}`}
                      className="font-mono text-xs underline @max-lg:break-all"
                    >
                      {order.id}
                    </Link>
                    <TestLabel sessionId={order.stripeSessionId} />
                    {!order.userId && (
                      <span className="ml-2 text-ink-mute">guest</span>
                    )}
                    <span className="block text-ink-mute @lg:whitespace-nowrap">
                      {dateTime.format(order.createdAt)}
                    </span>
                  </td>
                  <td className="pr-4 break-words @lg:min-w-32">
                    {order.items
                      .map((item) => item.name ?? `${item.scene}/${item.package}`)
                      .join(", ")}
                    <span className="block text-ink-mute @lg:hidden">
                      {statusLabel(order)}
                    </span>
                  </td>
                  <td className="pr-4 @max-lg:hidden">{statusLabel(order)}</td>
                  <td className="text-right tabular-nums @lg:whitespace-nowrap">
                    {priceText(order.total)}
                    {order.refundedAmount > 0 && (
                      <span className="block text-ink-mute">
                        −{priceText(order.refundedAmount)} refunded
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </ScrollTable>
          )}
        </Panel>

        <Panel
          id="sessions-title"
          title="Sessions"
          className="@2xl:col-span-2 @5xl:col-span-3"
        >
          {sessions.length === 0 ? (
            <p className="text-ink-mute">No active sessions.</p>
          ) : (
            <ScrollTable
              label="Session list"
              head={[["Browser"], ["Started"], ["Expires"], ["IP"]]}
            >
              {sessions.map((item) => (
                <tr key={item.id}>
                  <td className="min-w-48 pr-4">
                    {item.userAgent ? (
                      <details>
                        <summary className="cursor-pointer">
                          {browserName(item.userAgent)}
                        </summary>
                        <span className="wrap-anywhere text-ink-mute">
                          {item.userAgent}
                        </span>
                      </details>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="pr-4 whitespace-nowrap">
                    {dateTime.format(item.createdAt)}
                  </td>
                  <td className="pr-4 whitespace-nowrap">
                    {dateTime.format(item.expiresAt)}
                  </td>
                  <td className="font-mono text-xs">
                    {item.ipAddress ?? "—"}
                  </td>
                </tr>
              ))}
            </ScrollTable>
          )}
        </Panel>
      </div>
    </main>
  );
}
