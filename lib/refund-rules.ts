// Pure rules for refunds and disputes. No `@/` imports, so the tests load
// this file directly.
//
// Stripe delivers events more than once and in any order, so every function
// here gives the same result when an event is repeated or arrives late.
import type { OrderStatus } from "@prisma/client";

export type PaymentState = {
  total: number;
  /** Cents the shop did not keep: Stripe refunds plus lost disputes. */
  refundedAmount: number;
  disputeId: string | null;
  /** "inquiry", "open", "won" or "lost". */
  disputeState: string | null;
  /** Cents taken back by lost disputes. */
  disputeLostAmount: number;
};

export type PaymentChange = Omit<PaymentState, "total"> & {
  status: OrderStatus;
};

/** The status of a paid order with these refunds and disputes. */
export function paymentStatusOf(state: PaymentState): OrderStatus {
  if (state.disputeState === "open" || state.disputeState === "inquiry")
    return "DISPUTED";
  // A lost dispute ends the access, even if only part of the money is gone.
  if (
    state.disputeLostAmount > 0 ||
    // A free order has nothing that could have been refunded.
    (state.total > 0 && state.refundedAmount >= state.total)
  )
    return "REFUNDED";
  return state.refundedAmount > 0 ? "PARTIALLY_REFUNDED" : "PAID";
}

function change(
  state: PaymentState,
  update: Partial<PaymentState> = {},
): PaymentChange {
  const next = { ...state, ...update };
  return {
    status: paymentStatusOf(next),
    refundedAmount: next.refundedAmount,
    disputeId: next.disputeId,
    disputeState: next.disputeState,
    disputeLostAmount: next.disputeLostAmount,
  };
}

/**
 * `amountRefunded` is the cumulative `amount_refunded` of the charge. The
 * stored amount never goes down, so an older event changes nothing.
 */
export function afterRefund(state: PaymentState, amountRefunded: number) {
  return change(state, {
    refundedAmount: Math.min(
      state.total,
      Math.max(
        state.refundedAmount,
        amountRefunded + state.disputeLostAmount,
      ),
    ),
  });
}

/**
 * An inquiry (status `warning_*`) is a question of the bank: no money is
 * taken yet and the payment can still be refunded.
 */
export function afterDisputeOpened(
  state: PaymentState,
  disputeId: string,
  inquiry = false,
) {
  // Closed or already escalated: an older event changes nothing.
  const outdated =
    state.disputeId === disputeId && state.disputeState !== "inquiry";
  return outdated
    ? change(state)
    : change(state, {
        disputeId,
        disputeState: inquiry ? "inquiry" : "open",
      });
}

/**
 * A lost dispute is final. One that closed without a loss can still be lost,
 * as happens when an inquiry escalates.
 */
export function afterDisputeClosed(
  state: PaymentState,
  dispute: { disputeId: string; lost: boolean; amount: number },
) {
  const { disputeId, lost, amount } = dispute;
  if (state.disputeId === disputeId && state.disputeState === "lost")
    return change(state);
  if (!lost) return change(state, { disputeId, disputeState: "won" });
  return change(state, {
    disputeId,
    disputeState: "lost",
    disputeLostAmount: Math.min(state.total, state.disputeLostAmount + amount),
    refundedAmount: Math.min(state.total, state.refundedAmount + amount),
  });
}

export function remainingRefund(order: {
  total: number;
  refundedAmount: number;
}) {
  return Math.max(0, order.total - order.refundedAmount);
}

type RefundableOrder = {
  status: OrderStatus;
  paymentIntentId: string | null;
  total: number;
  refundedAmount: number;
  disputeState: string | null;
};

/** Why the admin may not refund the order, or null. */
export function refundBlocker(order: RefundableOrder) {
  if (!order.paymentIntentId) return "This order has no Stripe payment.";
  // Stripe refuses this itself should an inquiry have escalated meanwhile.
  if (order.status === "DISPUTED" && order.disputeState !== "inquiry")
    return "A disputed payment cannot be refunded.";
  if (order.status === "REFUNDED" || !remainingRefund(order))
    return "This order is already refunded.";
  return order.status === "PENDING" ? "This order is not paid." : null;
}

/** "3", "3.50" or "3,5" in cents. Null unless it is a positive amount. */
export function parseEuroAmount(text: string) {
  const match = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents || null;
}

/**
 * Checks the body of a refund request. `refundedAmount` is what the admin saw
 * when confirming, so that a request from an outdated page refunds nothing.
 */
export function parseRefundRequest(
  body: Record<string, unknown>,
  order: RefundableOrder,
):
  | { ok: true; amount: number }
  | { ok: false; status: 400 | 409; error: string } {
  const blocker = refundBlocker(order);
  if (blocker) return { ok: false, status: 409, error: blocker };
  if (body.refundedAmount !== order.refundedAmount)
    return {
      ok: false,
      status: 409,
      error: "The order changed in the meantime. Reload the page.",
    };
  const { amount } = body;
  if (
    typeof amount !== "number" ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    amount > remainingRefund(order)
  )
    return {
      ok: false,
      status: 400,
      error: "Enter an amount that is not more than what remains.",
    };
  return { ok: true, amount };
}

/**
 * True if the `amount_refunded` of the charge is what the shop has recorded.
 * Lost disputes are part of `refundedAmount` but are no refunds in Stripe.
 */
export function stripeAgrees(
  order: { refundedAmount: number; disputeLostAmount: number },
  amountRefunded: number,
) {
  return amountRefunded === order.refundedAmount - order.disputeLostAmount;
}

/** True if a refund of this status returned no money. */
export function refundFailed(status: string | null) {
  return status === "failed" || status === "canceled";
}

/**
 * Two clicks on the same order state give the same key, so Stripe refunds
 * once. `rejected` counts the refunds Stripe declined or failed for this
 * order: it repeats that answer for the key, so a new attempt needs a new one.
 */
export function refundIdempotencyKey(
  orderId: string,
  refundedAmount: number,
  amount: number,
  rejected: number,
) {
  return `refund/${orderId}/${refundedAmount}/${amount}/${rejected}`;
}
