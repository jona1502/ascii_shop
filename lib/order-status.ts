import type { OrderStatus, Prisma } from "@prisma/client";
import {
  isVoidTestOrder,
  revenueWhere,
  type StripeEnv,
} from "./stripe-mode.ts";
import { sameEmail } from "./email-match.ts";

/**
 * A partial refund keeps the downloads. A full refund and a dispute (open or
 * lost) end them. Access checks use `canDownload` or `downloadableWhere`,
 * which also know the mode of the shop.
 */
export const downloadStatuses = [
  "PAID",
  "PARTIALLY_REFUNDED",
] as const satisfies readonly OrderStatus[];

export function hasDownloads(status: OrderStatus) {
  return (downloadStatuses as readonly OrderStatus[]).includes(status);
}

/** Whether the files of this order may be handed out. */
export function canDownload(
  order: { status: OrderStatus; stripeSessionId: string },
  env: StripeEnv = process.env,
) {
  return (
    hasDownloads(order.status) && !isVoidTestOrder(order.stripeSessionId, env)
  );
}

/** `canDownload` as a condition of an order query. */
export function downloadableWhere(env: StripeEnv = process.env) {
  return {
    status: { in: [...downloadStatuses] },
    ...revenueWhere(env),
  } satisfies Prisma.OrderWhereInput;
}

/**
 * Orders whose checkout is done: with downloads, or waiting for the payment.
 * Their items leave the cart.
 */
export function orderedWhere(env: StripeEnv = process.env) {
  return {
    OR: [
      { status: { in: [...downloadStatuses] } },
      { status: "PENDING", paymentFailedAt: null },
    ],
    ...revenueWhere(env),
  } satisfies Prisma.OrderWhereInput;
}

/**
 * Orders that count for a customer: without those still waiting for their
 * payment or failed, and without test orders of a live shop, as in the CSV
 * export.
 */
export function countedOrdersWhere(env: StripeEnv = process.env) {
  return {
    status: { not: "PENDING" },
    ...revenueWhere(env),
  } satisfies Prisma.OrderWhereInput;
}

/**
 * Orders that end a customer's claim to a first-order discount: all of the
 * account or its address, paid, refunded, disputed or still waiting for the
 * payment. A failed payment is no order, and neither is a test order of a live
 * shop.
 */
export function earlierOrderWhere(
  userId: string,
  email: string,
  env: StripeEnv = process.env,
) {
  return {
    AND: [
      { OR: [{ userId }, { email: sameEmail(email) }] },
      { NOT: { status: "PENDING", paymentFailedAt: { not: null } } },
      revenueWhere(env),
    ],
  } satisfies Prisma.OrderWhereInput;
}

/** `statusLabels`, but telling a failed payment from a waiting one. */
export function statusLabel(order: {
  status: OrderStatus;
  paymentFailedAt: Date | null;
}) {
  return order.status === "PENDING" && order.paymentFailedAt
    ? "Payment failed"
    : statusLabels[order.status];
}

export const statusLabels: Record<OrderStatus, string> = {
  PENDING: "Payment pending",
  PAID: "Paid",
  PARTIALLY_REFUNDED: "Partially refunded",
  REFUNDED: "Refunded",
  DISPUTED: "Disputed",
};
