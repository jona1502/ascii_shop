import { pageCount, pageSize } from "@/lib/customer-rules";
import { prisma } from "@/lib/db";
import {
  buildOrderWhere,
  unsentMailWhere,
  type OrderFilter,
} from "@/lib/order-admin-rules";

export async function listOrders(filter: OrderFilter, requestedPage: number) {
  const where = buildOrderWhere(filter);
  const [total, unsent, countries] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.count({ where: unsentMailWhere }),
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
      email: true,
      userId: true,
      status: true,
      country: true,
      total: true,
      refundedAmount: true,
      mailedAt: true,
      items: {
        select: { scene: true, package: true, name: true },
        orderBy: { id: "asc" },
      },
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
