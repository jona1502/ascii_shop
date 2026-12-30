import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { TestLabel } from "@/components/admin-test-label";
import { WithdrawalCard } from "@/components/admin-withdrawal";
import { discountText } from "@/lib/discount-rules";
import { priceText } from "@/components/price-text";
import { requireAdmin } from "@/lib/admin";
import {
  awaitsDelivery,
  customItemName,
  customOrderIdOf,
} from "@/lib/custom-order-rules";
import { eventRetentionDays } from "@/lib/download-rules";
import { getOrder, getOrderDownloads } from "@/lib/order-admin";
import {
  changeEmailBlocker,
  countryLabel,
  isOrderId,
  mailBlocker,
  openCustomBlocker,
  paidBlocker,
  stripePaymentUrl,
} from "@/lib/order-admin-rules";
import { statusLabel } from "@/lib/order-status";
import { targetHistoryHref } from "@/lib/audit-rules";
import { refundBlocker, remainingRefund } from "@/lib/refund-rules";
import { isVoidTestOrder, otherModeBlocker } from "@/lib/stripe-mode";
import { orderWithdrawals } from "@/lib/withdrawal-admin";
import { OrderActions, OrderNote } from "./order-actions";

export const metadata: Metadata = {
  title: "Admin · Order",
  robots: { index: false, follow: false },
};

const dateTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

const mailKinds: Record<string, string> = {
  order: "Order confirmation",
  order_renewed: "New download links",
  custom_order: "Custom order confirmation",
  custom_message: "Custom order chat",
  withdrawal: "Withdrawal confirmation",
};

const disputeLabels: Record<string, string> = {
  inquiry: "Inquiry",
  open: "Open",
  won: "Closed without loss",
  lost: "Lost",
};

const amount = (cents: number | null) =>
  cents === null ? "Unknown" : priceText(cents);

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="space-y-4">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={`Table: ${head.join(", ")}`}
      className="overflow-x-auto"
    >
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-ink-mute">
          <tr>
            {head.map((label) => (
              <th key={label} className="py-2 pr-4 font-medium last:pr-0">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

const row = "border-b border-line align-top";
const cell = "py-3 pr-4 last:pr-0";

export default async function AdminOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const data = isOrderId(id) ? await getOrder(id) : null;
  if (!data) notFound();
  const { order, emails, history } = data;
  const downloads = await getOrderDownloads(order.id);
  const withdrawals = await orderWithdrawals(order);
  const payment = stripePaymentUrl(
    order.stripeSessionId,
    order.paymentIntentId,
  );
  // A custom order without its delivery has no links to make or to send.
  const held = awaitsDelivery(
    order.customOrder,
    order.items.map((item) => item.scene),
  );

  const details: [string, ReactNode][] = [
    ["Email", order.email],
    [
      "Customer",
      order.user ? (
        <Link href={`/admin/customers/${order.user.id}`} className="underline">
          {order.user.email}
        </Link>
      ) : (
        "guest"
      ),
    ],
    ["Status", statusLabel(order)],
    ...(order.paymentFailedAt
      ? ([
          ["Payment failed", dateTime.format(order.paymentFailedAt)],
        ] satisfies [string, ReactNode][])
      : []),
    ["Created", dateTime.format(order.createdAt)],
    ["Consent", dateTime.format(order.consentAt)],
    [
      "Consent text",
      // The list breaks anywhere for long ids; a sentence should not.
      <span key="consent" className="break-normal">
        {order.consentText ?? "Not stored"}
      </span>,
    ],
    [
      "Mail sent",
      order.mailedAt
        ? dateTime.format(order.mailedAt)
        : held
          ? "With the delivery (the confirmation is in the mail log)"
          : "Not sent",
    ],
    ["Country", countryLabel(order.country)],
    ["Net", amount(order.subtotal)],
    ["Tax", amount(order.tax)],
    ...(order.discount
      ? ([
          // The explanation goes to the value: a long label squeezes it.
          [
            "Discount",
            <span key="discount" className="break-normal">
              {priceText(order.discount)}
              {discountText(order)!.replace(/^Discount/, "")}
            </span>,
          ],
        ] satisfies [string, ReactNode][])
      : []),
    ["Gross", priceText(order.total)],
    ["Refunded", priceText(order.refundedAmount)],
    ["Dispute", disputeLabels[order.disputeState ?? ""] ?? "None"],
    ["Currency", order.currency.toUpperCase()],
    ["Order ID", order.id],
    ["Stripe session", order.stripeSessionId],
    [
      "Payment intent",
      order.paymentIntentId ? (
        <>
          {order.paymentIntentId}
          {payment && (
            <a
              href={payment}
              target="_blank"
              rel="noreferrer"
              className="block underline"
            >
              Open in Stripe
            </a>
          )}
        </>
      ) : (
        "—"
      ),
    ],
  ];

  return (
    <main className="space-y-10">
      <header className="space-y-2">
        <p className="font-mono text-sm text-ink-mute">
          &gt; admin /{" "}
          <Link href="/admin/orders" className="underline">
            orders
          </Link>
        </p>
        <h1 className="break-words">
          Order {order.id}
          <TestLabel sessionId={order.stripeSessionId} />
        </h1>
      </header>

      <Section id="details-title" title="Details">
        <dl className="grid max-w-2xl grid-cols-[max-content_1fr] gap-x-8 gap-y-2 text-sm">
          {details.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-ink-mute">{label}</dt>
              <dd className="min-w-0 break-all">{value}</dd>
            </div>
          ))}
        </dl>
      </Section>

      {withdrawals.length > 0 && (
        <Section id="withdrawals-title" title="Withdrawal declarations">
          <ul className="max-w-2xl space-y-4">
            {withdrawals.map((withdrawal) => (
              <WithdrawalCard key={withdrawal.id} withdrawal={withdrawal} />
            ))}
          </ul>
        </Section>
      )}

      <OrderActions
        id={order.id}
        email={order.email}
        mailed={order.mailedAt !== null}
        mailBlocker={mailBlocker(order)}
        emailBlocker={changeEmailBlocker(order)}
        linkBlocker={paidBlocker(order) ?? (held ? openCustomBlocker : null)}
        revocableLinks={downloads.revocable}
        // The account downloads without a link.
        accountAccess={
          !held &&
          order.userId !== null &&
          !order.downloadsRevokedAt &&
          !paidBlocker(order)
        }
        refundedAmount={order.refundedAmount}
        refundable={remainingRefund(order)}
        refundBlocker={
          otherModeBlocker(order.stripeSessionId, process.env) ??
          refundBlocker(order)
        }
        inquiry={order.disputeState === "inquiry"}
      />

      <OrderNote id={order.id} note={order.note} />

      <Section id="items-title" title="Items">
        <Table
          head={
            order.discount
              ? ["Name", "Package", "List price", "Paid"]
              : ["Name", "Package", "Price"]
          }
        >
          {order.items.map((item) => (
            <tr key={item.id} className={row}>
              <td className={cell}>
                {order.customOrder && customOrderIdOf(item.scene) ? (
                  <Link
                    href={`/admin/custom/${order.customOrder.id}`}
                    className="underline"
                  >
                    {item.name ?? customItemName}
                  </Link>
                ) : (
                  (item.name ?? `${item.scene}/${item.package}`)
                )}
              </td>
              <td className={`${cell} font-mono text-xs`}>{item.package}</td>
              {order.discount ? (
                <td className={`${cell} tabular-nums`}>
                  {priceText(item.listPrice ?? item.price)}
                </td>
              ) : null}
              <td className={`${cell} tabular-nums`}>
                {priceText(item.price)}
              </td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section id="downloads-title" title="Downloads">
        {isVoidTestOrder(order.stripeSessionId, process.env) && (
          <p className="text-ink-mute">
            Test orders have no downloads while the shop takes live payments.
          </p>
        )}
        {downloads.unavailable && (
          <p className="text-ink-mute">Downloads are currently unavailable.</p>
        )}
        {downloads.rows.length === 0 ? (
          <p className="text-ink-mute">No download links on record.</p>
        ) : (
          <>
            <Table head={["File", "Downloads", "Link"]}>
              {downloads.rows.map((file) => (
                <tr key={file.file} className={row}>
                  <td
                    className={`${cell} min-w-32 font-mono text-xs break-all`}
                  >
                    {file.file}
                  </td>
                  <td className={`${cell} tabular-nums`}>
                    {file.count}
                    {file.lastAt && (
                      <span className="block text-ink-mute">
                        last {dateTime.format(file.lastAt)}
                      </span>
                    )}
                  </td>
                  <td className={cell}>
                    {file.url && file.expiresAt ? (
                      <>
                        <a
                          href={file.url}
                          rel="noreferrer"
                          className="underline"
                        >
                          Download
                        </a>
                        <span className="block text-ink-mute">
                          until {dateTime.format(file.expiresAt)}
                        </span>
                      </>
                    ) : (
                      <span className="text-ink-mute">Not active</span>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
            <p className="max-w-2xl text-sm text-ink-mute">
              Counted when the shop passes a file on, which mail scanners can
              also trigger, and kept for {eventRetentionDays} days. Opening a
              link here counts too.
            </p>
          </>
        )}
      </Section>

      <Section id="mails-title" title="Mail log">
        {emails.length === 0 ? (
          <p className="text-ink-mute">No mails logged.</p>
        ) : (
          <Table head={["Date", "Kind", "Recipient", "Status", "Error"]}>
            {emails.map((mail) => (
              <tr key={mail.id} className={row}>
                <td className={`${cell} whitespace-nowrap`}>
                  {dateTime.format(mail.createdAt)}
                </td>
                <td className={cell}>{mailKinds[mail.kind] ?? mail.kind}</td>
                <td className={`${cell} min-w-40 break-all`}>{mail.to}</td>
                <td
                  className={`${cell} ${mail.status === "failed" ? "text-danger" : ""}`}
                >
                  {mail.status === "failed"
                    ? "Failed"
                    : mail.status === "sent"
                      ? "Sent"
                      : mail.status}
                </td>
                <td className={`${cell} min-w-40 break-words text-ink-mute`}>
                  {mail.error ?? "—"}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      <Section id="history-title" title="History">
        <p className="text-sm">
          <Link
            href={targetHistoryHref("order", order.id)}
            className="inline-block py-1 underline"
          >
            Details in the audit log
          </Link>
        </p>
        {history.length === 0 ? (
          <p className="text-ink-mute">No admin actions yet.</p>
        ) : (
          <Table head={["Date", "Actor", "Action"]}>
            {history.map((entry) => (
              <tr key={entry.id} className={row}>
                <td className={`${cell} whitespace-nowrap`}>
                  {dateTime.format(entry.createdAt)}
                </td>
                <td className={`${cell} min-w-40 break-all`}>
                  {entry.actorEmail}
                </td>
                <td className={`${cell} font-mono text-xs`}>{entry.action}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
    </main>
  );
}
