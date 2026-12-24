import { adminRoute } from "@/lib/admin-action";
import { prisma } from "@/lib/db";
import { sameEmail } from "@/lib/email-match";
import { orderError, resolveOrder } from "@/lib/order-admin";
import {
  changeEmailBlocker,
  parseEmailChange,
} from "@/lib/order-admin-rules";
import { deliverOrderMail } from "@/lib/order-delivery";
import { revokeDownloadLinks } from "@/lib/r2";

/**
 * Corrects a mistyped email address and sends the order confirmation there.
 * Body: { email: string, confirmed: true }, the second saying that the admin
 * checked that this person is the buyer. All links sent before stop working.
 *
 * The change stays when the mail fails (`mail: "failed"`): the order then
 * counts as not mailed, so the resend action sends the full confirmation.
 * The audit entries hold no address, because anonymizing a customer does not
 * reach the audit log.
 */
export const POST = adminRoute(async ({ request, body, audit }) => {
  const order = await resolveOrder(request);
  if (order instanceof Response) return order;
  const blocker = changeEmailBlocker(order);
  if (blocker) return orderError(blocker, 409);
  const input = parseEmailChange(body, order.email);
  if (!input.ok) return orderError(input.error, 400);
  const email = input.value;
  const target = { targetType: "order", targetId: order.id };

  const revoked = await prisma.$transaction(
    async (tx) => {
      // The lock of deliverOrderMail: a mail still going out to the old
      // address ends first, so it cannot mark the order as mailed afterwards.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${order.stripeSessionId}, 0))`;
      const account = await tx.user.findFirst({
        where: { emailVerified: true, email: sameEmail(email) },
        select: { id: true },
      });
      const { count } = await tx.order.updateMany({
        where: { id: order.id, email: order.email, userId: null },
        data: { email, userId: account?.id ?? null, mailedAt: null },
      });
      if (!count) return null;
      const links = await revokeDownloadLinks(tx, order.id);
      await audit(
        {
          ...target,
          action: "order.change_email",
          after: { revokedLinks: links, linkedAccount: Boolean(account) },
        },
        tx,
      );
      return links;
    },
    // Waiting for a mail in flight takes longer than the default.
    { timeout: 55_000 },
  );
  if (revoked === null)
    return orderError(
      "The order changed in the meantime. Reload and check it.",
      409,
    );

  let mail: "sent" | "already" | "unpaid" | "failed";
  try {
    mail = await deliverOrderMail(order.id);
  } catch (error) {
    console.error("[admin] order mail to a corrected address failed", {
      orderId: order.id,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    mail = "failed";
  }
  await audit({ ...target, action: "order.change_email_mail", after: { mail } });
  return { ok: true, revoked, mail };
});
