// Server only: stores custom wallpaper orders and their chat. Nothing here
// sends mail, checks the shop switch or counts limits, the callers do.
import type { CustomAuthor, CustomOrderStatus } from "@prisma/client";
import {
  awaitsDelivery,
  canMove,
  checkBrief,
  checkMessage,
  customLimitKey,
  customLimits,
  customPriceCents,
  customScenePrefix,
  lockedOrderStatuses,
  openStatuses,
  type Brief,
} from "@/lib/custom-order-rules";
import { prisma } from "@/lib/db";
import { consume } from "@/lib/rate-limit";
import { revenueWhere } from "@/lib/stripe-mode";

/** Counts one order or message of an account; false once over the limit. */
export function withinCustomLimit(
  kind: keyof typeof customLimits,
  userId: string,
) {
  return consume(customLimitKey(kind, userId), customLimits[kind]);
}

/** An unpaid order. Throws for a brief that `checkBrief` would refuse. */
export async function createDraft(
  userId: string,
  brief: Brief,
  db: Pick<typeof prisma, "customOrder"> = prisma,
) {
  const { motif, description, screen } = brief;
  const errors = checkBrief({ motif, description, screen, rights: "on" });
  if (!userId || Object.keys(errors).length)
    throw new Error("Invalid custom order.");
  return db.customOrder.create({
    data: {
      userId,
      motif,
      description,
      screen,
      priceCents: customPriceCents,
    },
  });
}

/** The order with its chat, only for its owner. */
export async function findForUser(id: string, userId: string, db = prisma) {
  // An undefined value would drop the condition.
  if (!id || !userId) return null;
  return db.customOrder.findFirst({
    where: { id, userId },
    include: {
      order: { select: { status: true, stripeSessionId: true } },
      messages: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: { attachments: { orderBy: { createdAt: "asc" } } },
      },
    },
  });
}

const readField = {
  CUSTOMER: "customerReadAt",
  SHOP: "shopReadAt",
} as const;

export type NewMessage = {
  customOrderId: string;
  author: CustomAuthor;
  body: string;
  /** Of the customer, to restrict the write to their own order. */
  userId?: string;
  /** Stored objects, each noted as `PendingFile`. */
  files?: NewAttachment[];
};

export type NewAttachment = {
  key: string;
  name: string;
  contentType: string;
  size: number;
};

/**
 * Adds one message. Refused for drafts, and for the customer once the order is
 * refunded or disputed. The caller has to check who may write. On success,
 * `notify` is true if the other side had read everything before, `reopened` if
 * the message took a preview or approval back.
 */
export async function addMessage(input: NewMessage, db = prisma) {
  const { customOrderId, author, userId, files = [] } = input;
  const { body, error } = checkMessage(input.body, files.length > 0);
  if (error) return { ok: false as const, error };
  const refused = {
    ok: false as const,
    error: "This order takes no messages.",
  };
  return db.$transaction(async (tx) => {
    const now = new Date();
    // First the write: it locks the row, so parallel messages take turns.
    const { count } = await tx.customOrder.updateMany({
      where: {
        id: customOrderId,
        status: { not: "DRAFT" },
        // Erased with its account: nobody is left to read it.
        description: { not: "" },
        ...(userId !== undefined && { userId }),
        ...(author === "CUSTOMER" && {
          order: { is: { status: { notIn: [...lockedOrderStatuses] } } },
        }),
      },
      data: { lastMessageAt: now, [readField[author]]: now },
    });
    if (!count) return refused;
    const order = await tx.customOrder.findUnique({
      where: { id: customOrderId },
    });
    if (!order) return refused;
    const seen =
      order[readField[author === "CUSTOMER" ? "SHOP" : "CUSTOMER"]];
    const unread = await tx.customMessage.count({
      where: { customOrderId, author, ...(seen && { createdAt: { gt: seen } }) },
    });
    const message = await tx.customMessage.create({
      data: { customOrderId, author, body, createdAt: now },
    });
    if (files.length) {
      const taken = await tx.pendingFile.deleteMany({
        where: { key: { in: files.map((file) => file.key) } },
      });
      // Swept or attached meanwhile: roll the message back.
      if (taken.count !== files.length) throw new Error("A file is gone.");
      // One millisecond apart, so they keep their order.
      await tx.customAttachment.createMany({
        data: files.map((file, index) => ({
          ...file,
          messageId: message.id,
          createdAt: new Date(now.getTime() + index),
        })),
      });
    }
    let reopened = false;
    if (author === "CUSTOMER") {
      const back = await tx.customOrder.updateMany({
        where: { id: customOrderId, status: { in: ["PREVIEW", "APPROVED"] } },
        data: { status: "IN_PROGRESS", approvedAt: null },
      });
      reopened = back.count > 0;
    }
    return {
      ok: true as const,
      message,
      status: reopened ? ("IN_PROGRESS" as const) : order.status,
      reopened,
      notify: unread === 0,
      /** When the other side last read the chat. */
      otherReadAt: seen,
      /** Null once the account is gone. */
      userId: order.userId,
    };
  });
}

type Move = {
  customOrderId: string;
  from: CustomOrderStatus;
  to: CustomOrderStatus;
} & (
  | { actor: "shop" }
  | { actor: "customer"; userId: string }
  /** The payment: links the order that was just created. */
  | { actor: "webhook"; orderId: string }
);

/**
 * Changes the status, only from `from`. False if the move is not allowed for
 * the actor or the order is no longer in that status.
 */
export async function moveStatus(
  move: Move,
  db: Pick<typeof prisma, "customOrder"> = prisma,
) {
  const { customOrderId, from, to } = move;
  if (!canMove(from, to, move.actor)) return false;
  if (move.actor === "customer" && !move.userId) return false;
  if (move.actor === "webhook" && !move.orderId) return false;
  const now = new Date();
  const { count } = await db.customOrder.updateMany({
    where: {
      id: customOrderId,
      status: from,
      ...(move.actor === "customer" && {
        userId: move.userId,
        order: { is: { status: { notIn: [...lockedOrderStatuses] } } },
      }),
    },
    data: {
      status: to,
      ...(move.actor === "webhook" && { orderId: move.orderId }),
      // Delivery keeps the time of an approval.
      ...(to !== "DELIVERED" && { approvedAt: to === "APPROVED" ? now : null }),
      ...(to === "DELIVERED" && { deliveredAt: now }),
    },
  });
  return count > 0;
}

/** `userId` restricts the customer's marker to their own order. */
export async function markRead(
  customOrderId: string,
  reader: CustomAuthor,
  db = prisma,
  userId?: string,
  at = new Date(),
) {
  await db.customOrder.updateMany({
    where: { id: customOrderId, ...(userId !== undefined && { userId }) },
    data: { [readField[reader]]: at },
  });
}

/** What counts against the limit of the settings. */
export function countOpen(db = prisma) {
  return db.customOrder.count({
    where: {
      status: { in: [...openStatuses] },
      user: { is: { banned: false } },
      order: {
        is: { status: { not: "REFUNDED" }, ...revenueWhere(process.env) },
      },
    },
  });
}

/** True while the order is a custom one whose files are not delivered. */
export async function isOpenCustomOrder(
  orderId: string,
  db: Pick<typeof prisma, "customOrder" | "orderItem"> = prisma,
) {
  if (!orderId) return false;
  const linked = await db.customOrder.findFirst({
    where: { orderId },
    select: { status: true },
  });
  if (linked) return awaitsDelivery(linked, []);
  // Paid, but the draft was gone or taken: there is nothing to deliver either.
  const orphaned = await db.orderItem.count({
    // Escaped: "_" is a wildcard for Prisma.
    where: {
      orderId,
      scene: { startsWith: customScenePrefix.replace("_", "\\_") },
    },
  });
  return orphaned > 0;
}
