import type { OrderStatus } from "@prisma/client";

/**
 * A partial refund keeps the downloads. A full refund and a dispute (open or
 * lost) end them. Every access check uses this list.
 */
export const downloadStatuses = [
  "PAID",
  "PARTIALLY_REFUNDED",
] as const satisfies readonly OrderStatus[];

export function hasDownloads(status: OrderStatus) {
  return (downloadStatuses as readonly OrderStatus[]).includes(status);
}

export const statusLabels: Record<OrderStatus, string> = {
  PENDING: "Pending",
  PAID: "Paid",
  PARTIALLY_REFUNDED: "Partially refunded",
  REFUNDED: "Refunded",
  DISPUTED: "Disputed",
};
