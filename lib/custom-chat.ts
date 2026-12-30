// Server only: the chat of a custom order, its status changes and the mails
// about them. Callers check the origin and who is signed in.
import type { CustomAuthor, Prisma } from "@prisma/client";
import {
  isUnread,
  shopMoves,
  type ChatLock,
  type ChatView,
  type ShopAction,
} from "@/lib/custom-chat-rules";
import {
  addMessage,
  countOpen,
  markRead,
  moveStatus,
  type NewAttachment,
  withinCustomLimit,
} from "@/lib/custom-order";
import {
  checkMessage,
  lockedOrderStatuses,
} from "@/lib/custom-order-rules";
import { isAnonymizedEmail, isRemovedAddress } from "@/lib/customer-rules";
import { prisma } from "@/lib/db";
import { countedOrdersWhere } from "@/lib/order-status";
import type { AuditClient, AuditEntry } from "@/lib/admin-action";
import { consume } from "@/lib/rate-limit";

export type CustomMail = {
  customOrderId: string;
  orderId: string | null;
  userId: string;
  to: string;
};

/** Everything that reaches outside, replaced by the tests. */
export type ChatDeps = {
  db: typeof prisma;
  /** Counts one message of a customer. */
  withinLimit: (userId: string) => Promise<boolean>;
  /** True once per key, see `tellCustomer`. */
  claim: (key: string) => Promise<boolean>;
  release: (key: string) => Promise<unknown>;
  mail: (mail: CustomMail) => Promise<unknown>;
  notify: (
    kind: "custom-message",
    detail: { customOrderId: string; shopReadAt: number },
  ) => void;
  /** Runs a task after the response. */
  later: (task: () => Promise<void>) => void;
};

const CLAIM_MS = 30 * 24 * 60 * 60 * 1000;

// Mail and alert are loaded late: they need Next and the templates.
function defaultDeps(): ChatDeps {
  return {
    db: prisma,
    withinLimit: (userId) => withinCustomLimit("message", userId),
    claim: (key) => consume(key, { limit: 1, windowMs: CLAIM_MS }),
    release: (key) => prisma.rateLimit.deleteMany({ where: { key } }),
    mail: async (mail) => (await import("@/lib/email")).sendCustomMail(mail),
    notify: (kind, detail) =>
      void import("@/lib/notify").then(({ notifyOperator }) =>
        notifyOperator(kind, detail),
      ),
    later: (task) =>
      void import("next/server").then(({ after }) => after(task)),
  };
}

const time = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

const include = {
  order: { select: { status: true } },
  messages: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: {
      attachments: {
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, contentType: true, size: true },
      },
    },
  },
} satisfies Prisma.CustomOrderInclude;

type Loaded = Prisma.CustomOrderGetPayload<{ include: typeof include }>;

export function chatLock(order: { status: string } | null): ChatLock {
  return lockedOrderStatuses.find((status) => status === order?.status) ?? null;
}

export function chatView(
  order: Pick<Loaded, "status" | "order" | "messages" | "description">,
): ChatView {
  return {
    status: order.status,
    locked: order.description === "" ? "ERASED" : chatLock(order.order),
    messages: order.messages.map((message) => ({
      id: message.id,
      author: message.author,
      body: message.body,
      at: message.createdAt.toISOString(),
      time: time.format(message.createdAt),
      attachments: message.attachments,
    })),
  };
}

/** Null for unknown and foreign ids alike. */
export async function chatForCustomer(
  id: string,
  userId: string,
  { db }: Pick<ChatDeps, "db"> = defaultDeps(),
) {
  // An undefined value would drop the condition.
  if (!id || !userId) return null;
  const order = await db.customOrder.findFirst({
    where: { id, userId },
    include,
  });
  return order && chatView(order);
}

/** Drafts do not exist for the shop. */
export async function chatForShop(
  id: string,
  { db }: Pick<ChatDeps, "db"> = defaultDeps(),
) {
  if (!id) return null;
  const order = await db.customOrder.findFirst({
    where: { id, status: { not: "DRAFT" } },
    include,
  });
  return order && chatView(order);
}

/**
 * The mail that a new message waits in the chat. At most one until the customer has read the chat again, and none for a removed
 * or banned account.
 */
async function tellCustomer(customOrderId: string, deps: ChatDeps) {
  const order = await deps.db.customOrder.findUnique({
    where: { id: customOrderId },
    select: {
      userId: true,
      orderId: true,
      customerReadAt: true,
      user: { select: { email: true, banned: true } },
    },
  });
  const { userId, user } = order ?? {};
  if (!order || !userId || !user || user.banned || isRemovedAddress(user.email))
    return;
  const key = `custom:mail:${customOrderId}:${order.customerReadAt?.getTime() ?? 0}`;
  if (!(await deps.claim(key))) return;
  try {
    await deps.mail({
      customOrderId,
      orderId: order.orderId,
      userId,
      to: user.email,
    });
  } catch (error) {
    // A later message may mail again.
    await deps.release(key);
    throw error;
  }
}

function tellLater(customOrderId: string, deps: ChatDeps) {
  deps.later(() =>
    tellCustomer(customOrderId, deps).catch((error) => {
      console.error("[custom] customer mail failed", {
        customOrderId,
        error: error instanceof Error ? error.message : "Unknown error",
      });
    }),
  );
}

export type SendInput = {
  customOrderId: string;
  author: CustomAuthor;
  body: unknown;
  /** Required for the customer: restricts the write to their own order. */
  userId?: string;
  /** Already stored, see `sendFiles` of lib/custom-files.ts. */
  files?: NewAttachment[];
};

export type SendResult = { ok: true } | { ok: false; error: string };

const refused = { ok: false, error: "This order takes no messages." } as const;

/** The one way a message gets into a chat, with its limit and notifications. */
export async function sendMessage(
  { customOrderId, author, userId, body, files }: SendInput,
  deps: ChatDeps = defaultDeps(),
): Promise<SendResult> {
  const checked = checkMessage(body, Boolean(files?.length));
  if (checked.error) return { ok: false, error: checked.error };
  const customer = author === "CUSTOMER";
  if (customer) {
    // Before the limit, so that foreign ids do not count.
    const own =
      userId &&
      (await deps.db.customOrder.findFirst({
        where: { id: customOrderId, userId },
        select: { id: true },
      }));
    if (!own) return refused;
    if (!(await deps.withinLimit(userId)))
      return {
        ok: false,
        error: "You sent many messages. Please try again in an hour.",
      };
  }
  const result = await addMessage(
    {
      customOrderId,
      author,
      body: checked.body,
      userId: customer ? userId : undefined,
      files,
    },
    deps.db,
  );
  if (!result.ok) return result;
  // Asked for every reply, so that a failed mail is made up for. The claim of
  // `tellCustomer` keeps it at one.
  if (!customer) tellLater(customOrderId, deps);
  else if (result.notify)
    deps.notify("custom-message", {
      customOrderId,
      shopReadAt: result.otherReadAt?.getTime() ?? 0,
    });
  return { ok: true };
}

/**
 * A status button of the admin, together with its audit entry. False if the
 * order is not in a status that allows it.
 */
export async function changeStatus(
  customOrderId: string,
  action: ShopAction,
  audit: (entry: AuditEntry, db?: AuditClient) => Promise<void>,
  deps: ChatDeps = defaultDeps(),
) {
  const { to, audit: name } = shopMoves[action];
  const moved = await deps.db.$transaction(async (tx) => {
    const order = await tx.customOrder.findUnique({
      where: { id: customOrderId },
      select: {
        status: true,
        description: true,
        order: { select: { status: true } },
      },
    });
    if (!order || order.description === "" || chatLock(order.order))
      return false;
    const from = order.status;
    const done = await moveStatus(
      { customOrderId, from, to, actor: "shop" },
      tx,
    );
    if (done)
      await audit(
        {
          action: name,
          targetType: "customOrder",
          targetId: customOrderId,
          before: { status: from },
          after: { status: to },
        },
        tx,
      );
    return done;
  });
  return moved;
}

/**
 * Marks the chat read as far as it was shown: `upTo` is the time of the newest
 * message on the screen. Newer messages of the other side stay unread.
 */
export async function markSeen(
  customOrderId: string,
  reader: CustomAuthor,
  upTo: unknown,
  { db }: Pick<ChatDeps, "db"> = defaultDeps(),
  userId?: string,
) {
  const shown = typeof upTo === "string" ? new Date(upTo) : null;
  let at = new Date();
  if (shown && !Number.isNaN(shown.getTime())) {
    const newer = await db.customMessage.count({
      where: {
        customOrderId,
        author: reader === "CUSTOMER" ? "SHOP" : "CUSTOMER",
        createdAt: { gt: shown },
      },
    });
    if (newer) at = shown;
  }
  await markRead(customOrderId, reader, db, userId, at);
}

/** The customer's paid custom orders, newest first. */
export async function listForCustomer(userId: string) {
  const orders = await prisma.customOrder.findMany({
    where: { userId, status: { not: "DRAFT" } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      createdAt: true,
      motif: true,
      description: true,
      status: true,
      lastMessageAt: true,
      customerReadAt: true,
      order: { select: { status: true } },
    },
  });
  return orders.map((order) => ({
    ...order,
    unread: isUnread(order.lastMessageAt, order.customerReadAt),
    locked: chatLock(order.order),
  }));
}

/** Whether the account header shows the page. */
export async function hasCustomOrders(userId: string) {
  return (
    (await prisma.customOrder.count({
      where: { userId, status: { not: "DRAFT" } },
    })) > 0
  );
}

/**
 * The customer as the admin shows them. A deleted or anonymized account has no
 * address: the placeholder anonymizing wrote is not one.
 */
export function shopCustomer(
  user: { id: string; name: string; email: string } | null,
) {
  if (!user) return { name: "Deleted account", email: null };
  if (isAnonymizedEmail(user.email, user.id))
    return { name: "Anonymized account", email: null };
  return { name: user.name || "No name", email: user.email };
}

/** The paid orders: unread first, then those in progress, then the latest. */
export async function listForShop(
  { db }: Pick<ChatDeps, "db"> = defaultDeps(),
) {
  const orders = await db.customOrder.findMany({
    where: { status: { not: "DRAFT" } },
    select: {
      id: true,
      createdAt: true,
      motif: true,
      description: true,
      screen: true,
      priceCents: true,
      status: true,
      lastMessageAt: true,
      shopReadAt: true,
      user: { select: { id: true, name: true, email: true } },
      order: {
        select: {
          id: true,
          status: true,
          paymentFailedAt: true,
          stripeSessionId: true,
        },
      },
      messages: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 1,
        select: { author: true, body: true, createdAt: true },
      },
    },
  });
  return orders
    .map(({ user, ...order }) => ({
      ...order,
      customer: shopCustomer(user),
      unread: isUnread(order.lastMessageAt, order.shopReadAt),
    }))
    .sort(
      (a, b) =>
        Number(b.unread) - Number(a.unread) ||
        Number(a.status === "DELIVERED") - Number(b.status === "DELIVERED") ||
        (b.lastMessageAt ?? b.createdAt).getTime() -
          (a.lastMessageAt ?? a.createdAt).getTime(),
    );
}

/** One order with what the admin shows about it, null for drafts. */
export async function detailForShop(
  id: string,
  { db }: Pick<ChatDeps, "db"> = defaultDeps(),
) {
  if (!id) return null;
  const order = await db.customOrder.findFirst({
    where: { id, status: { not: "DRAFT" } },
    select: {
      id: true,
      motif: true,
      description: true,
      screen: true,
      status: true,
      deliveredAt: true,
      userId: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          emailVerified: true,
          banned: true,
          createdAt: true,
        },
      },
      order: {
        select: {
          id: true,
          status: true,
          stripeSessionId: true,
          paymentFailedAt: true,
          total: true,
          refundedAmount: true,
          country: true,
          consentAt: true,
          createdAt: true,
        },
      },
    },
  });
  if (!order) return null;
  const { userId } = order;
  const [orderCount, customOrderCount] = userId
    ? await Promise.all([
        db.order.count({ where: { userId, ...countedOrdersWhere() } }),
        db.customOrder.count({
          where: { userId, status: { not: "DRAFT" } },
        }),
      ])
    : [null, null];
  return {
    ...order,
    customer: shopCustomer(order.user),
    orderCount,
    customOrderCount,
  };
}

/** For the overview of the admin. `unread` counts the pills of the list. */
export async function countsForShop(
  { db }: Pick<ChatDeps, "db"> = defaultDeps(),
) {
  const paid = { status: { not: "DRAFT" } } as const;
  const [total, inProgress, unread] = await Promise.all([
    db.customOrder.count({ where: paid }),
    countOpen(db),
    db.customOrder.count({
      where: {
        ...paid,
        // `isUnread` as a condition.
        OR: [
          { shopReadAt: null, lastMessageAt: { not: null } },
          { lastMessageAt: { gt: db.customOrder.fields.shopReadAt } },
        ],
      },
    }),
  ]);
  return { total, inProgress, unread };
}
