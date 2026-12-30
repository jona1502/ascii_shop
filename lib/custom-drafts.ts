// Server only: the Checkout Sessions of unpaid custom orders. A draft that is
// gone must not stay payable.
import type Stripe from "stripe";
import { lockedOrderStatuses } from "@/lib/custom-order-rules";
import type { prisma } from "@/lib/db";

/**
 * Held by everything that makes or ends the draft of an account, until the
 * end of its transaction.
 */
export const draftLockKey = (userId: string) => `custom-checkout:${userId}`;

/**
 * Ends a session that must not be paid any more. False if it has been paid
 * already. Throws while Stripe cannot say.
 */
export async function closeSession(stripe: Stripe, id: string) {
  const { sessions } = stripe.checkout;
  let status;
  try {
    status = (await sessions.retrieve(id)).status;
  } catch (error) {
    // A session of another Stripe account or mode cannot be paid here.
    if ((error as { code?: string }).code === "resource_missing") return true;
    throw error;
  }
  if (status === "open") {
    try {
      await sessions.expire(id);
      return true;
    } catch (error) {
      // Paid or expired in this very moment.
      status = (await sessions.retrieve(id)).status;
      if (status === "open") throw error;
    }
  }
  return status !== "complete";
}

export type PaidDraft = {
  customOrderId: string;
  /** Missing while the payment has not reached the shop. */
  orderId: string | undefined;
};

/**
 * Ends the sessions of the drafts of an account that is about to go. Returns
 * the drafts that were paid and not refunded, which must stay, or null while
 * Stripe cannot be asked: then nothing may be deleted. Run it in a
 * transaction, it locks out new checkouts of the account.
 */
export async function closeDraftSessions(
  db: Pick<typeof prisma, "customOrder" | "order" | "$executeRaw">,
  userId: string,
  stripe: () => Stripe,
): Promise<PaidDraft[] | null> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${draftLockKey(userId)}, 0))`;
  const drafts = await db.customOrder.findMany({
    where: { userId, orderId: null },
    select: { id: true, stripeSessionId: true },
  });
  const paid: PaidDraft[] = [];
  for (const { id, stripeSessionId } of drafts) {
    if (!stripeSessionId) continue;
    try {
      if (await closeSession(stripe(), stripeSessionId)) continue;
    } catch (error) {
      console.error("[custom] open payment could not be checked", {
        customOrderId: id,
        error: error instanceof Error ? error.message : "Unknown error",
      });
      return null;
    }
    const order = await db.order.findFirst({
      where: { stripeSessionId },
      select: { id: true, status: true },
    });
    const locked = lockedOrderStatuses.some((s) => s === order?.status);
    if (!locked) paid.push({ customOrderId: id, orderId: order?.id });
  }
  return paid;
}
