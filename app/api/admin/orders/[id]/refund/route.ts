import Stripe from "stripe";
import { adminRoute } from "@/lib/admin-action";
import { prisma } from "@/lib/db";
import { orderError, resolveOrder } from "@/lib/order-admin";
import { parseRefundRequest, refundIdempotencyKey } from "@/lib/refund-rules";
import { getStripe } from "@/lib/stripe";

/**
 * Refunds the payment in Stripe. The order itself is not changed here: the
 * charge.refunded webhook does that, as it does for refunds made in Stripe.
 */
export const POST = adminRoute(async ({ request, body, audit }) => {
  const order = await resolveOrder(request);
  if (order instanceof Response) return order;
  const input = parseRefundRequest(body, order);
  if (!input.ok) return orderError(input.error, input.status);
  const { amount } = input;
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
  await audit({
    ...target,
    action: replayed ? "order.refund_repeated" : "order.refund",
    before: { refundedAmount: order.refundedAmount },
    after: { amount, refundId: refund.id, status: refund.status },
  });
  return { ok: true, replayed };
});
