import Stripe from "stripe";
import { priceText } from "@/components/price-text";
import { adminRoute } from "@/lib/admin-action";
import { prisma } from "@/lib/db";
import { orderError, resolveOrder } from "@/lib/order-admin";
import {
  parseRefundRequest,
  refundFailed,
  refundIdempotencyKey,
  stripeAgrees,
} from "@/lib/refund-rules";
import { getStripe } from "@/lib/stripe";
import { otherModeBlocker } from "@/lib/stripe-mode";

/** The charge of the payment as Stripe has it now. */
async function loadCharge(paymentIntentId: string) {
  const payment = await getStripe().paymentIntents.retrieve(paymentIntentId, {
    expand: ["latest_charge"],
  });
  const charge = payment.latest_charge;
  if (!charge || typeof charge === "string")
    throw new Error("The payment has no charge.");
  return charge;
}

/**
 * Refunds the payment in Stripe. The order itself is not changed here: the
 * charge.refunded webhook does that, as it does for refunds made in Stripe.
 */
export const POST = adminRoute(async ({ request, body, audit }) => {
  const order = await resolveOrder(request);
  if (order instanceof Response) return order;
  const otherMode = otherModeBlocker(order.stripeSessionId, process.env);
  if (otherMode) return orderError(otherMode, 409);
  const input = parseRefundRequest(body, order);
  if (!input.ok) return orderError(input.error, input.status);
  const { amount } = input;

  // The database lags behind Stripe, and misses refunds when the webhook is
  // not subscribed. Stripe is asked first, and without an answer nothing is
  // refunded.
  let charge: Stripe.Charge;
  try {
    charge = await loadCharge(order.paymentIntentId!);
  } catch (error) {
    console.error("[admin] could not read the payment", {
      orderId: order.id,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return orderError(
      "Stripe could not be asked about earlier refunds. Nothing was refunded.",
      503,
    );
  }
  if (!stripeAgrees(order, charge.amount_refunded))
    return orderError(
      `Nothing was refunded: Stripe shows ${priceText(charge.amount_refunded)} refunded for this payment, the shop ${priceText(order.refundedAmount - order.disputeLostAmount)}. Reload in a moment, or check the payment and the webhook in Stripe.`,
      409,
    );

  const target = { targetType: "order", targetId: order.id };
  const rejected = await prisma.auditLog.count({
    where: { ...target, action: "order.refund_rejected" },
  });

  let refund: Stripe.Response<Stripe.Refund>;
  try {
    refund = await getStripe().refunds.create(
      {
        payment_intent: order.paymentIntentId!,
        amount,
        metadata: { order_id: order.id },
      },
      {
        idempotencyKey: refundIdempotencyKey(
          order.id,
          order.refundedAmount,
          amount,
          rejected,
        ),
      },
    );
  } catch (error) {
    console.error("[admin] refund failed", {
      orderId: order.id,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    // Only a 400 says for sure that nothing was refunded.
    if (error instanceof Stripe.errors.StripeError && error.statusCode === 400) {
      await audit({
        ...target,
        action: "order.refund_rejected",
        after: { amount, code: error.code ?? null },
      });
      return orderError(`Stripe rejected the refund: ${error.message}`, 409);
    }
    return orderError(
      "Stripe did not confirm the refund. Check the payment in Stripe before you try again.",
      503,
    );
  }

  const replayed =
    refund.lastResponse.headers["idempotent-replayed"] === "true";
  const { status } = refund;
  const failed = refundFailed(status);
  await audit({
    ...target,
    action: failed
      ? "order.refund_rejected"
      : replayed
        ? "order.refund_repeated"
        : "order.refund",
    before: { refundedAmount: order.refundedAmount },
    after: { amount, refundId: refund.id, status },
  });
  if (failed)
    return orderError(
      `No money was returned: Stripe reports the refund as ${status}.`,
      409,
    );
  return { ok: true, replayed, status };
}, { freshCode: true });
