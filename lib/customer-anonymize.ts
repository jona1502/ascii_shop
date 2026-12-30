import type Stripe from "stripe";
import type { AdminContext } from "@/lib/admin-action";
import { closeDraftSessions } from "@/lib/custom-drafts";
import { eraseCustomOrders } from "@/lib/custom-order-erase";
import {
  anonymizedEmail,
  anonymizedUserData,
  isAnonymizedEmail,
  ownDeclarationAddresses,
} from "@/lib/customer-rules";
import { prisma } from "@/lib/db";
import { sameEmail } from "@/lib/email-match";
import { getStripe } from "@/lib/stripe";

type Audit = AdminContext["audit"];

/**
 * Anonymizes instead of deleting: the user row stays (orders keep their
 * link and the retention duty is met), but everything that identifies the
 * person is gone. One transaction, so a failure leaves nothing half done.
 *
 * - user: email, name, image replaced or cleared, banned for good
 * - sessions, accounts (password hashes, OAuth tokens), cart: deleted
 * - pending verification and reset tokens for the old address: deleted
 * - orders and mail log entries with the old address: address replaced,
 *   internal order notes and error texts of the rewritten mail log rows
 *   cleared
 * - download records of those orders: kept as proof of delivery, the IP
 *   hashes cleared
 * - custom orders: the Checkout Sessions of drafts are expired first, see
 *   `closeDraftSessions`. A draft that was paid stays, without its brief, and
 *   comes back as `paidDrafts`. Else see `eraseCustomOrders`. `attachmentKeys` comes back besides
 *   the counts, the caller deletes those objects after the commit
 * - withdrawal declarations that name those orders or the old address: kept
 *   with their time and order number, address replaced, name and items
 *   cleared
 * - mail log entries of declarations sent from another address of the
 *   customer (see `ownDeclarationAddresses`): address replaced, error text
 *   cleared
 *
 * The user is read again inside the transaction, so the confirmation and
 * the rewrites use the address that is current right now, not the one from
 * an earlier read. Returns "notfound", "already", "mismatch", "unchecked"
 * (Stripe could not be asked about an open payment, nothing was changed) or
 * the counts with the attachment keys, the undelivered custom orders and the
 * paid drafts.
 *
 * The audit entry holds ids and counts only, never the old address, because
 * the audit log is append-only.
 */
export async function anonymizeCustomer(
  userId: string,
  confirm: unknown,
  audit: Audit,
  stripe: () => Stripe = getStripe,
) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true },
    });
    if (!user) return "notfound" as const;
    if (isAnonymizedEmail(user.email, user.id)) return "already" as const;
    if (confirm !== user.email) return "mismatch" as const;

    // Before any write: without an answer of Stripe nothing changes.
    const paidDrafts = await closeDraftSessions(tx, user.id, stripe);
    if (!paidDrafts) return "unchecked" as const;

    const oldEmail = user.email;
    const replacement = anonymizedEmail(user.id);
    const byAddress = sameEmail(oldEmail);

    const sessions = await tx.session.deleteMany({
      where: { userId: user.id },
    });
    const accounts = await tx.account.deleteMany({
      where: { userId: user.id },
    });
    await tx.cart.deleteMany({ where: { userId: user.id } });
    await tx.verification.deleteMany({
      where: {
        OR: [
          { identifier: byAddress },
          // The code that confirms an address.
          { identifier: `email-verification-otp-${oldEmail.toLowerCase()}` },
          { value: user.id },
        ],
      },
    });
    // Read first: guest mails were logged without a user, possibly to an
    // address the customer has changed since, so they match by order only.
    const ownOrders = await tx.order.findMany({
      where: { OR: [{ userId: user.id }, { email: byAddress }] },
      select: { id: true, email: true },
    });
    const orderIds = ownOrders.map((order) => order.id);
    const orders = await tx.order.updateMany({
      where: { id: { in: orderIds } },
      // Notes are free text and may name the person.
      data: { email: replacement, note: null },
    });
    // Before the declarations are rewritten. Their mails to another address
    // were logged without order and user, so only the address finds them.
    const declarations = await tx.withdrawal.findMany({
      where: { orderKey: { in: orderIds } },
      select: { name: true, email: true },
    });
    const otherAddresses = ownDeclarationAddresses(declarations, {
      name: user.name,
      emails: [oldEmail, ...ownOrders.map((order) => order.email)],
    });
    const mails = await tx.emailLog.updateMany({
      where: {
        OR: [
          { userId: user.id },
          { to: byAddress },
          { orderId: { in: orderIds } },
          {
            kind: "withdrawal",
            orderId: null,
            userId: null,
            to: { in: otherAddresses },
          },
        ],
      },
      data: { to: replacement, error: null },
    });
    const downloads = await tx.downloadEvent.updateMany({
      where: { orderId: { in: orderIds }, ipHash: { not: null } },
      data: { ipHash: null },
    });
    const withdrawals = await tx.withdrawal.updateMany({
      where: {
        OR: [
          { orderKey: { in: orderIds } },
          // "in", not "equals": that one reads "_" and "%" as wildcards.
          { email: { in: [oldEmail], mode: "insensitive" } },
        ],
      },
      data: { email: replacement, name: "", items: "" },
    });
    const { attachmentKeys, unfulfilled, ...custom } = await eraseCustomOrders(
      tx,
      { OR: [{ userId: user.id }, { orderId: { in: orderIds } }] },
      paidDrafts.map((draft) => draft.customOrderId),
    );
    await tx.user.update({
      where: { id: user.id },
      data: anonymizedUserData(user.id),
    });

    const result = {
      sessionsRevoked: sessions.count,
      accountsDeleted: accounts.count,
      ordersAnonymized: orders.count,
      mailLogsAnonymized: mails.count,
      downloadIpsCleared: downloads.count,
      withdrawalsAnonymized: withdrawals.count,
      customDraftsDeleted: custom.draftsDeleted,
      customOrdersScrubbed: custom.ordersScrubbed,
      customMessagesDeleted: custom.messagesDeleted,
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
    return { ...result, attachmentKeys, unfulfilled, paidDrafts };
  },
  // Several requests to Stripe.
  { timeout: 55_000 });
}
