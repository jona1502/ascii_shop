import { isOpenCustomOrder } from "./custom-order";
import { prisma } from "./db";
import { sendCustomOrderMail, sendOrderMail } from "./email";
import { canDownload } from "./order-status";

/**
 * "sent": the confirmation went out now. "already": it had been sent before.
 * "unpaid": the order has no download access (unpaid, refunded, disputed or a
 * test order in a live shop), nothing was sent.
 */
export type DeliveryResult = "sent" | "already" | "unpaid";

/**
 * Sends the order confirmation once and sets `Order.mailedAt`. Safe to call
 * concurrently for the same order. Throws when the mail could not be sent;
 * `mailedAt` then stays empty, so a later call tries again.
 *
 * A custom order that is not delivered gets its confirmation without links
 * instead, once per address by the mail log. `mailedAt` stays empty, so the
 * same call sends the download mail once the order is DELIVERED.
 */
export async function deliverOrderMail(
  orderId: string,
): Promise<DeliveryResult> {
  const { stripeSessionId } = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { stripeSessionId: true },
  });
  return prisma.$transaction(
    async (tx) => {
      // Stripe can retry while an earlier delivery still has an email in flight.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${stripeSessionId}, 0))`;
      const current = await tx.order.findUniqueOrThrow({
        where: { id: orderId },
        select: { status: true, mailedAt: true },
      });
      if (!canDownload({ status: current.status, stripeSessionId }))
        return "unpaid";
      if (current.mailedAt) return "already";
      if (await isOpenCustomOrder(orderId, tx)) {
        const { email } = await tx.order.findUniqueOrThrow({
          where: { id: orderId },
          select: { email: true },
        });
        const sent = await tx.emailLog.count({
          where: { orderId, kind: "custom_order", to: email, status: "sent" },
        });
        if (sent) return "already";
        await sendCustomOrderMail(orderId);
        return "sent";
      }
      await sendOrderMail(orderId);
      await tx.order.update({
        where: { id: orderId },
        data: { mailedAt: new Date() },
      });
      return "sent";
    },
    { timeout: 55_000 },
  );
}

/**
 * A resend for a custom order that is not delivered. The first confirmation
 * carries the legal texts, so it goes out if it never did. Only then does the
 * variant without them follow.
 */
export async function resendCustomOrderMail(
  orderId: string,
): Promise<"sent" | "unpaid"> {
  const result = await deliverOrderMail(orderId);
  if (result !== "already") return result;
  await sendCustomOrderMail(orderId, true);
  return "sent";
}
