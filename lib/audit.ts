import {
  buildAuditWhere,
  recordPaths,
  targetPath,
  type AuditFilter,
} from "@/lib/audit-rules";
import { pageCount, pageSize } from "@/lib/customer-rules";
import { prisma } from "@/lib/db";

type Target = { targetType: string | null; targetId: string | null };

/** Which of the listed records still exist, per target type. */
async function existingTargets(entries: Target[]) {
  const ids = (type: string) => [
    ...new Set(
      entries.flatMap((entry) =>
        entry.targetType === type && entry.targetId ? [entry.targetId] : [],
      ),
    ),
  ];
  const [users, orders, products, categories, customOrders] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: ids("user") } },
      select: { id: true },
    }),
    prisma.order.findMany({
      where: { id: { in: ids("order") } },
      select: { id: true },
    }),
    // Scenes are recorded by their slug.
    prisma.product.findMany({
      where: { slug: { in: ids("Product") } },
      select: { slug: true },
    }),
    prisma.category.findMany({
      where: { slug: { in: ids("Category") } },
      select: { slug: true },
    }),
    prisma.customOrder.findMany({
      where: { id: { in: ids("customOrder") } },
      select: { id: true },
    }),
  ]);
  return new Map([
    ["user", new Set(users.map((user) => user.id))],
    ["order", new Set(orders.map((order) => order.id))],
    ["Product", new Set(products.map((product) => product.slug))],
    ["Category", new Set(categories.map((category) => category.slug))],
    ["customOrder", new Set(customOrders.map((order) => order.id))],
  ]);
}

export async function listAuditEntries(
  filter: AuditFilter,
  requestedPage: number,
) {
  const where = buildAuditWhere(filter);
  const [total, actions, types] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.groupBy({ by: ["action"], orderBy: { action: "asc" } }),
    prisma.auditLog.groupBy({
      by: ["targetType"],
      orderBy: { targetType: "asc" },
    }),
  ]);
  const pages = pageCount(total);
  const page = Math.min(requestedPage, pages);

  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  const existing = await existingTargets(rows);
  const entries = rows.map((row) => {
    const type = row.targetType ?? "";
    const gone =
      recordPaths.has(type) && !existing.get(type)?.has(row.targetId ?? "");
    return {
      ...row,
      href: gone ? null : targetPath(row.targetType, row.targetId),
    };
  });

  return {
    entries,
    total,
    page,
    pages,
    actions: actions.map((row) => row.action),
    types: types.flatMap((row) => (row.targetType ? [row.targetType] : [])),
  };
}
