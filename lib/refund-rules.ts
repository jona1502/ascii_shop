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
  /** "open", "won" or "lost". */
  disputeState: string | null;
  /** Cents taken back by lost disputes. */
  disputeLostAmount: number;
};

export type PaymentChange = Omit<PaymentState, "total"> & {
  status: OrderStatus;
};

function statusOf(state: PaymentState): OrderStatus {
  if (state.disputeState === "open") return "DISPUTED";
  // A lost dispute ends the access, even if only part of the money is gone.
  if (state.disputeLostAmount > 0 || state.refundedAmount >= state.total)
    return "REFUNDED";
  return state.refundedAmount > 0 ? "PARTIALLY_REFUNDED" : "PAID";
}

function change(
  state: PaymentState,
  update: Partial<PaymentState> = {},
): PaymentChange {
  const next = { ...state, ...update };
  return {
    status: statusOf(next),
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

export function afterDisputeOpened(state: PaymentState, disputeId: string) {
  const closed =
    state.disputeId === disputeId && state.disputeState !== "open";
  return closed
    ? change(state)
    : change(state, { disputeId, disputeState: "open" });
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
