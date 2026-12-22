// Pure rules for checkouts whose payment is confirmed later, e.g. SEPA debit.
// No imports besides types, so the tests can load this file directly.
//
// Stripe delivers events more than once and in any order.
import type { OrderStatus } from "@prisma/client";

/** "pending": the customer is done, the money is not there yet. */
export type CheckoutOutcome = "paid" | "pending" | "failed";

/**
 * What a checkout event says about the payment, or null to ignore it. A
 * discount code of 100 percent ends with `no_payment_required`: nothing is
 * left to pay, so the order counts as paid.
 */
export function checkoutOutcome(
  type: string,
  paymentStatus: string,
  amountTotal?: number | null,
): CheckoutOutcome | null {
  if (paymentStatus === "no_payment_required")
    return type === "checkout.session.completed" && amountTotal === 0
      ? "paid"
      : null;
  const paid = paymentStatus === "paid";
  if (type === "checkout.session.completed")
    return paid ? "paid" : paymentStatus === "unpaid" ? "pending" : null;
  if (type === "checkout.session.async_payment_succeeded")
    return paid ? "paid" : null;
  if (type === "checkout.session.async_payment_failed")
    return paid ? null : "failed";
  return null;
}

/**
 * What an outcome does to the order of the session. Only an order that waits
 * for its payment (PENDING) is ever changed, and a failed one can still be
 * confirmed, because received money wins.
 */
export function orderStep(
  order: { status: OrderStatus; paymentFailedAt: Date | null } | null,
  outcome: CheckoutOutcome,
): "create" | "confirm" | "fail" | "none" {
  if (!order) return "create";
  if (order.status !== "PENDING") return "none";
  if (outcome === "paid") return "confirm";
  return outcome === "failed" && !order.paymentFailedAt ? "fail" : "none";
}

/**
 * Whether this step is the one that brings the money of the order. True once
 * per order, as only a PENDING order is ever confirmed.
 */
export function becomesPaid(
  step: ReturnType<typeof orderStep>,
  outcome: CheckoutOutcome,
) {
  return step === "confirm" || (step === "create" && outcome === "paid");
}

/**
 * A refund or dispute can arrive before the confirmation of the payment. Its
 * amounts are recorded, but only the confirmation ends PENDING: any other
 * status could give access to files that were not paid for.
 */
export function keepUnpaid<T extends { status: OrderStatus }>(
  current: OrderStatus,
  change: T,
): T {
  return current === "PENDING" ? { ...change, status: current } : change;
}
