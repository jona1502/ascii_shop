import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { sameEmail } from "@/lib/email-match";
import {
  netSpent,
  pageCount,
  pageSize,
  shapeCustomerExport,
  spentStatuses,
} from "@/lib/customer-rules";
import { countedOrdersWhere } from "@/lib/order-status";
import { revenueWhere } from "@/lib/stripe-mode";

/** Orders of a customer: linked by user, or guest orders with the same email. */
function ordersOf(user: { id: string; email: string }): Prisma.OrderWhereInput {
  return {
    OR: [
      { userId: user.id },
      { email: sameEmail(user.email) },
    ],
  };
}

export async function listCustomers(query: string, requestedPage: number) {
  const where: Prisma.UserWhereInput = query
    ? {
        OR: [
          { email: { contains: query, mode: "insensitive" } },
          { name: { contains: query, mode: "insensitive" } },
        ],
      }
    : {};
  const total = await prisma.user.count({ where });
  const pages = pageCount(total);
  const page = Math.min(requestedPage, pages);

  const users = await prisma.user.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      emailVerified: true,
      banned: true,
      createdAt: true,
      _count: {
        select: { orders: { where: countedOrdersWhere(process.env) } },
      },
    },
  });

  const sums = await prisma.order.groupBy({
    by: ["userId"],
    where: {
      userId: { in: users.map((user) => user.id) },
      status: { in: [...spentStatuses] },
      ...revenueWhere(process.env),
    },
    _sum: { total: true, refundedAmount: true },
  });
  const spent = new Map(
    sums.map((row) => [
      row.userId,
      netSpent(row._sum.total, row._sum.refundedAmount),
    ]),
  );

  return {
    total,
    page,
    pages,
    customers: users.map(({ _count, ...user }) => ({
      ...user,
      orderCount: _count.orders,
      spent: spent.get(user.id) ?? 0,
    })),
  };
}

/** Everything the detail page shows. Session tokens are never selected. */
export async function getCustomer(id: string) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      emailVerified: true,
      banned: true,
      banReason: true,
      banExpires: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  if (!user) return null;

  const [sessions, orders, credentials] = await Promise.all([
    prisma.session.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        createdAt: true,
        expiresAt: true,
        ipAddress: true,
        userAgent: true,
      },
    }),
    prisma.order.findMany({
      where: ordersOf(user),
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        createdAt: true,
        stripeSessionId: true,
        status: true,
        paymentFailedAt: true,
        total: true,
        refundedAmount: true,
        userId: true,
        items: { select: { scene: true, package: true, name: true } },
      },
    }),
    prisma.account.count({ where: { userId: id, providerId: "credential" } }),
  ]);

  return { user, sessions, orders, hasPassword: credentials > 0 };
}

/** The JSON file of a GDPR access request. */
export async function buildCustomerExport(id: string, now = new Date()) {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return null;

  // Guest mails carry no user id, only the order.
  const ownOrders = await prisma.order.findMany({
    where: ordersOf(user),
    select: { id: true },
  });
  const [accounts, sessions, orders, emails, downloads] = await Promise.all([
    prisma.account.findMany({
      where: { userId: id },
      select: { providerId: true, createdAt: true },
    }),
    prisma.session.findMany({
      where: { userId: id },
      orderBy: { createdAt: "asc" },
      select: {
        ipAddress: true,
        userAgent: true,
        impersonatedBy: true,
        createdAt: true,
        expiresAt: true,
      },
    }),
    prisma.order.findMany({
      where: ordersOf(user),
      orderBy: { createdAt: "asc" },
      include: {
        items: {
          include: {
            links: {
              select: { file: true, createdAt: true, expiresAt: true },
            },
          },
        },
      },
    }),
    prisma.emailLog.findMany({
      where: {
        OR: [
          { userId: id },
          { to: sameEmail(user.email) },
          { orderId: { in: ownOrders.map((order) => order.id) } },
        ],
      },
      orderBy: { createdAt: "asc" },
      select: { kind: true, status: true, createdAt: true },
    }),
    prisma.downloadEvent.findMany({
      where: { orderId: { in: ownOrders.map((order) => order.id) } },
      orderBy: { createdAt: "asc" },
      select: {
        orderId: true,
        file: true,
        result: true,
        ipHash: true,
        createdAt: true,
      },
    }),
  ]);

  // By address only: a declaration naming the order may come from a stranger.
  const withdrawals = await prisma.withdrawal.findMany({
    where: {
      // "in", not "equals": that one reads "_" and "%" as wildcards.
      email: {
        in: [user.email, ...orders.map((order) => order.email)],
        mode: "insensitive",
      },
    },
    orderBy: { createdAt: "asc" },
    select: {
      createdAt: true,
      name: true,
      email: true,
      orderNumber: true,
      items: true,
      confirmationSentAt: true,
      handledAt: true,
    },
  });

  // By order too: a paid one outlives a deleted account.
  const customOrders = await prisma.customOrder.findMany({
    where: {
      OR: [
        { userId: id },
        { orderId: { in: ownOrders.map((order) => order.id) } },
      ],
    },
    orderBy: { createdAt: "asc" },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
        include: { attachments: { orderBy: { createdAt: "asc" } } },
      },
    },
  });

  return shapeCustomerExport(
    {
      user,
      accounts,
      sessions,
      orders,
      emails,
      downloads,
      withdrawals,
      customOrders,
    },
    now,
  );
}
