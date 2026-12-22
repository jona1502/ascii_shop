import type { OrderStatus, Prisma } from "@prisma/client";
import {
  isVoidTestOrder,
  revenueWhere,
  type StripeEnv,
} from "./stripe-mode.ts";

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

export const statusLabels: Record<OrderStatus, string> = {
  PENDING: "Pending",
  PAID: "Paid",
  PARTIALLY_REFUNDED: "Partially refunded",
  REFUNDED: "Refunded",
  DISPUTED: "Disputed",
};
