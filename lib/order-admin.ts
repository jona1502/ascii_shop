import { pageCount, pageSize } from "@/lib/customer-rules";
import { prisma } from "@/lib/db";
import { downloadRows } from "@/lib/download-rules";
import {
  buildOrderWhere,
  orderIdFromPath,
  unsentMailWhere,
  type OrderFilter,
} from "@/lib/order-admin-rules";
import { getActiveSignedLinks } from "@/lib/r2";

export async function listOrders(filter: OrderFilter, requestedPage: number) {
  const where = buildOrderWhere(filter);
  const [total, unsent, countries] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.count({ where: unsentMailWhere() }),
    prisma.order.groupBy({ by: ["country"], orderBy: { country: "asc" } }),
  ]);
  const pages = pageCount(total);
  const page = Math.min(requestedPage, pages);

  const orders = await prisma.order.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: {
      id: true,
      createdAt: true,
      stripeSessionId: true,
      email: true,
      userId: true,
      status: true,
      paymentFailedAt: true,
      country: true,
      total: true,
      refundedAmount: true,
      mailedAt: true,
      items: {
        select: { scene: true, package: true, name: true },
        orderBy: { id: "asc" },
      },
      customOrder: { select: { id: true } },
    },
  });

  return {
    orders,
    total,
    page,
    pages,
    unsent,
    /** Country codes that occur in any order, without "unknown". */
    countries: countries.flatMap((row) => (row.country ? [row.country] : [])),
  };
}

/** Everything the detail page shows from the database. */
export async function getOrder(id: string) {
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, email: true } },
      items: { orderBy: { id: "asc" } },
      customOrder: { select: { id: true } },
    },
  });
  if (!order) return null;

  const [emails, history] = await Promise.all([
    prisma.emailLog.findMany({
      where: { orderId: id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
    prisma.auditLog.findMany({
      where: { targetType: "order", targetId: id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { id: true, createdAt: true, actorEmail: true, action: true },
    }),
  ]);

  return { order, emails, history };
}

/** The usable links, or null when storage is not configured or failing. */
async function activeLinks(orderId: string) {
  try {
    return await getActiveSignedLinks(orderId);
  } catch (error) {
    console.error("[admin] could not sign download links", {
      orderId,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return null;
  }
}

/**
 * Downloads per file of the order. `revocable` counts the links that could
 * still work, also those the order status blocks at the moment.
 */
export async function getOrderDownloads(orderId: string) {
  const [linked, counted, revocable, active] = await Promise.all([
    prisma.downloadLink.findMany({
      where: { orderItem: { orderId } },
      distinct: ["file"],
      select: { file: true },
    }),
    prisma.downloadEvent.groupBy({
      by: ["file"],
      where: { orderId, result: "redirected" },
      _count: { _all: true },
      _max: { createdAt: true },
    }),
    prisma.downloadLink.count({
      where: {
        orderItem: { orderId },
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    }),
    activeLinks(orderId),
  ]);

  return {
    unavailable: active === null,
    revocable,
    rows: downloadRows({
      linked: linked.map((link) => link.file),
      counts: counted.map((entry) => ({
        file: entry.file,
        count: entry._count._all,
        lastAt: entry._max.createdAt,
      })),
      active: active ?? [],
    }),
  };
}

export function orderError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

/**
 * Loads the order of /api/admin/orders/<id>/..., or returns the error
 * Response to send.
 */
export async function resolveOrder(request: Request) {
  const id = orderIdFromPath(new URL(request.url).pathname);
  const order = id
    ? await prisma.order.findUnique({
        where: { id },
        select: {
          id: true,
          stripeSessionId: true,
          email: true,
          userId: true,
          status: true,
          mailedAt: true,
          total: true,
          refundedAmount: true,
          disputeState: true,
          disputeLostAmount: true,
          paymentIntentId: true,
          items: { select: { scene: true } },
        },
      })
    : null;
  return order ?? orderError("Order not found.", 404);
}
