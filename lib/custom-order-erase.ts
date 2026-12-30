// Removes the personal content of custom orders, for account deletion and
// anonymizing. No `@/` imports, so the tests load this file directly.
import type { Prisma } from "@prisma/client";
import { lockedOrderStatuses, openStatuses } from "./custom-order-rules.ts";

type Db = Pick<
  Prisma.TransactionClient,
  "customOrder" | "customMessage" | "customAttachment" | "pendingFile"
>;

/** The paid orders of `where` that wait for their delivery and can get it. */
export async function findUnfulfilled(
  db: Pick<Db, "customOrder">,
  where: Prisma.CustomOrderWhereInput,
) {
  const orders = await db.customOrder.findMany({
    where,
    select: {
      id: true,
      orderId: true,
      status: true,
      order: { select: { status: true } },
    },
  });
  return orders.flatMap(({ id, orderId, status, order }) =>
    orderId &&
    (openStatuses as readonly string[]).includes(status) &&
    !(lockedOrderStatuses as readonly string[]).includes(order?.status ?? "")
      ? [{ customOrderId: id, orderId }]
      : [],
  );
}

/**
 * Drafts go entirely, except those in `keep`, which were paid. A paid order keeps its row, as it belongs to an `Order`,
 * without description, chat and file entries. Run it in a transaction.
 *
 * `unfulfilled` are the paid orders that were not delivered yet: the caller
 * tells the operator, who can refund them.
 *
 * The returned keys name the objects in the private bucket. Delete them after
 * the commit with `discardFiles`. They are noted as `PendingFile` in the same
 * transaction, so the daily cleanup deletes what that call does not.
 */
export async function eraseCustomOrders(
  db: Db,
  where: Prisma.CustomOrderWhereInput,
  keep: string[] = [],
) {
  // By condition, so a draft that is being paid right now stays.
  const drafts = await db.customOrder.deleteMany({
    where: { AND: [where, { orderId: null, id: { notIn: keep } }] },
  });
  const orders = await db.customOrder.findMany({
    where,
    select: { id: true },
  });
  const unfulfilled = await findUnfulfilled(db, where);
  const ids = orders.map((order) => order.id);
  // Before the messages are read: it locks the rows against new ones.
  await db.customOrder.updateMany({
    where: { id: { in: ids } },
    data: { description: "" },
  });
  const messages = await db.customMessage.findMany({
    where: { customOrderId: { in: ids } },
    select: { id: true },
  });
  const byMessage = { messageId: { in: messages.map((row) => row.id) } };
  const files = await db.customAttachment.findMany({
    where: byMessage,
    select: { key: true },
  });
  await db.pendingFile.createMany({
    // Due at once.
    data: files.map(({ key }) => ({ key, createdAt: new Date(0) })),
    skipDuplicates: true,
  });
  await db.customAttachment.deleteMany({ where: byMessage });
  const removed = await db.customMessage.deleteMany({
    where: { customOrderId: { in: ids } },
  });
  return {
    draftsDeleted: drafts.count,
    ordersScrubbed: ids.length,
    messagesDeleted: removed.count,
    attachmentKeys: files.map((file) => file.key),
    unfulfilled,
  };
}
