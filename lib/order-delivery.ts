/**
 * "sent": the confirmation went out now. "already": it had been sent before.
 * "unpaid": the order is not in status PAID, nothing was sent.
 */
export type DeliveryResult = "sent" | "already" | "unpaid";

/**
 * Sends the order confirmation once and sets `Order.mailedAt`. Safe to call
 * concurrently for the same order. Throws when the mail could not be sent;
 * `mailedAt` then stays empty, so a later call tries again.
 */
export async function deliverOrderMail(
  orderId: string,
): Promise<DeliveryResult> {
  throw new Error(`Not implemented: delivery of order ${orderId}.`);
}
