import type Stripe from "stripe";
import { keepUnpaid } from "./checkout-rules";
import { prisma } from "./db";
import { deliverOrderMail } from "./order-delivery";
import {
  afterDisputeClosed,
  afterDisputeOpened,
  afterRefund,
  type PaymentChange,
  type PaymentState,
} from "./refund-rules";
import { checkoutSource, getStripe } from "./stripe";

const paymentEventTypes = [
  "charge.refunded",
  "charge.dispute.created",
  "charge.dispute.closed",
] as const;

export type PaymentEvent = Extract<
  Stripe.Event,
  { type: (typeof paymentEventTypes)[number] }
>;

export function isPaymentEvent(event: Stripe.Event): event is PaymentEvent {
  return (paymentEventTypes as readonly string[]).includes(event.type);
}

/** Dispute states after which Stripe expects no answer any more. */
const settled = new Set(["won", "lost", "warning_closed", "prevented"]);

/** Applies `apply` to the order of the payment. Returns its id, if any. */
function updateOrder(
  paymentIntentId: string,
  apply: (state: PaymentState) => PaymentChange,
) {
  return prisma.$transaction(async (tx) => {
    // Two events of one order must not both read the old amounts.
    const locked = await tx.$queryRaw<
      unknown[]
    >`SELECT 1 FROM "Order" WHERE "paymentIntentId" = ${paymentIntentId} FOR UPDATE`;
    // The order can be committed right after this query. Reading it then would
    // write without the lock, so it counts as not stored yet.
    if (!locked.length) return null;
    const order = await tx.order.findUnique({
      where: { paymentIntentId },
      select: {
        status: true,
        total: true,
        refundedAmount: true,
        disputeId: true,
        disputeState: true,
        disputeLostAmount: true,
      },
    });
    if (!order) return null;
    const { id } = await tx.order.update({
      where: { paymentIntentId },
      data: keepUnpaid(order.status, apply(order)),
      select: { id: true },
    });
    return id;
  });
}

/**
 * Applies a refund or dispute to its order. "retry" means the payment is the
 * shop's but the order is not stored yet, so Stripe has to send the event
 * again. Payments of others in the same Stripe account are "done".
 */
export async function applyPaymentEvent(
  event: PaymentEvent,
): Promise<"done" | "retry"> {
  const intent = event.data.object.payment_intent;
  const paymentIntentId = typeof intent === "string" ? intent : intent?.id;
  if (!paymentIntentId) return "done";

  if (event.type === "charge.refunded") {
    const charge = event.data.object;
    const found = await updateOrder(paymentIntentId, (state) =>
      afterRefund(state, charge.amount_refunded),
    );
    // Stripe copies the metadata of the payment intent to the charge.
    return !found && charge.metadata?.source === checkoutSource
      ? "retry"
      : "done";
  }

  const dispute = event.data.object;
  const closed =
    event.type === "charge.dispute.closed" || settled.has(dispute.status);
  const orderId = await updateOrder(paymentIntentId, (state) =>
    closed
      ? afterDisputeClosed(state, {
          disputeId: dispute.id,
          lost: dispute.status === "lost",
          amount: dispute.amount,
        })
      : afterDisputeOpened(
          state,
          dispute.id,
          dispute.status.startsWith("warning_"),
        ),
  );
  if (orderId) {
    // A dispute can hold back the confirmation. The change above is committed,
    // so a failing mail only makes Stripe send the event again.
    if (closed && dispute.status !== "lost") await deliverOrderMail(orderId);
    return "done";
  }
  // A dispute carries no metadata of the payment, so ask Stripe for it.
  const payment = await getStripe().paymentIntents.retrieve(paymentIntentId);
  return payment.metadata?.source === checkoutSource ? "retry" : "done";
}
