import type { AdminContext } from "@/lib/admin-action";
import { anonymizedEmail, anonymizedUserData } from "@/lib/customer-rules";
import { prisma } from "@/lib/db";

type Audit = AdminContext["audit"];

/**
 * Anonymizes instead of deleting: the user row stays (orders keep their
 * link and the retention duty is met), but everything that identifies the
 * person is gone. One transaction, so a failure leaves nothing half done.
 *
 * - user: email, name, image replaced or cleared, banned for good
 * - sessions, accounts (password hashes, OAuth tokens), cart: deleted
 * - pending verification and reset tokens for the old address: deleted
 * - orders and mail log entries with the old address: address replaced
 *
 * The audit entry holds ids and counts only, never the old address, because
 * the audit log is append-only.
 */
export async function anonymizeCustomer(
  user: { id: string; email: string },
  audit: Audit,
) {
  return prisma.$transaction(async (tx) => {
    const oldEmail = user.email;
    const replacement = anonymizedEmail(user.id);
    const byAddress = { equals: oldEmail, mode: "insensitive" as const };

    const sessions = await tx.session.deleteMany({
      where: { userId: user.id },
    });
    const accounts = await tx.account.deleteMany({
      where: { userId: user.id },
    });
    await tx.cart.deleteMany({ where: { userId: user.id } });
    await tx.verification.deleteMany({
      where: { OR: [{ identifier: byAddress }, { value: user.id }] },
    });
    const orders = await tx.order.updateMany({
      where: { OR: [{ userId: user.id }, { email: byAddress }] },
      data: { email: replacement },
    });
    const mails = await tx.emailLog.updateMany({
      where: { OR: [{ userId: user.id }, { to: byAddress }] },
      data: { to: replacement },
    });
    await tx.user.update({
      where: { id: user.id },
      data: anonymizedUserData(user.id),
    });

    const result = {
      sessionsRevoked: sessions.count,
      accountsDeleted: accounts.count,
      ordersAnonymized: orders.count,
      mailLogsAnonymized: mails.count,
    };
    await audit(
      {
        action: "customer.anonymize",
        targetType: "user",
        targetId: user.id,
        after: result,
      },
      tx,
    );
    return result;
  });
}
