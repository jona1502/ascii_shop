import Link from "next/link";
import { isRemovedAddress } from "@/lib/customer-rules";
import type { AdminWithdrawal } from "@/lib/withdrawal-admin";
import { matchLabels, receiptTime } from "@/lib/withdrawal-rules";
import { WithdrawalActions } from "./admin-withdrawal-actions";

/** One declaration, on the list and on the order page. */
export function WithdrawalCard({
  withdrawal,
  orderLink,
}: {
  withdrawal: AdminWithdrawal;
  orderLink?: boolean;
}) {
  const { id, orderId, handledAt, confirmationSentAt } = withdrawal;
  const details: [string, React.ReactNode][] = [
    ["Name", withdrawal.name || "Removed"],
    ["Email", withdrawal.email],
    [
      "Order number",
      orderLink && orderId ? (
        <Link href={`/admin/orders/${orderId}`} className="underline">
          {withdrawal.orderNumber}
        </Link>
      ) : (
        withdrawal.orderNumber
      ),
    ],
    ["Items", withdrawal.items || "Whole order"],
    ["Order match", matchLabels[withdrawal.match]],
    [
      "Confirmation",
      confirmationSentAt
        ? `Sent ${receiptTime(confirmationSentAt)}`
        : "Not sent",
    ],
    ["Status", handledAt ? `Handled ${receiptTime(handledAt)}` : "Open"],
  ];
  return (
    <li className="space-y-3 rounded-md border border-line p-4">
      <h3 className="font-semibold">Received {receiptTime(withdrawal.createdAt)}</h3>
      <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
        {details.map(([label, value]) => (
          <div key={label} className="sm:contents">
            <dt className="text-ink-mute">{label}</dt>
            <dd className="min-w-0 break-all">{value}</dd>
          </div>
        ))}
      </dl>
      <WithdrawalActions
        id={id}
        handled={handledAt !== null}
        canSend={
          confirmationSentAt === null && !isRemovedAddress(withdrawal.email)
        }
      />
    </li>
  );
}
