// Server only: what the admin sees of the withdrawal declarations.
import type { Prisma } from "@prisma/client";
import { pageCount, pageSize } from "./customer-rules";
import { prisma } from "./db";
import { matchState, type AdminStatus } from "./withdrawal-rules";

export async function listWithdrawals(
  status: AdminStatus,
  requestedPage: number,
) {
  const where: Prisma.WithdrawalWhereInput =
    status === "all"
      ? {}
      : { handledAt: status === "open" ? null : { not: null } };
  const total = await prisma.withdrawal.count({ where });
  const pages = pageCount(total);
  const page = Math.min(requestedPage, pages);
  const rows = await prisma.withdrawal.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  });
  const orders = await prisma.order.findMany({
    where: { id: { in: rows.map((row) => row.orderKey) } },
    select: { id: true, email: true },
  });
  const byId = new Map(orders.map((order) => [order.id, order]));
  return {
    total,
    page,
    pages,
    withdrawals: rows.map((row) => {
      const order = byId.get(row.orderKey);
      return {
        ...row,
        orderId: order?.id,
        match: matchState(row.email, order),
      };
    }),
  };
}

/** The declarations that name this order, newest first. */
export async function orderWithdrawals(order: { id: string; email: string }) {
  const rows = await prisma.withdrawal.findMany({
    where: { orderKey: order.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    // A stranger who knows the number must not fill the page.
    take: 50,
  });
  return rows.map((row) => ({
    ...row,
    orderId: order.id,
    match: matchState(row.email, order),
  }));
}

export type AdminWithdrawal = Awaited<
  ReturnType<typeof listWithdrawals>
>["withdrawals"][number];

/** The record of /api/admin/withdrawals/<id>/..., or the 404 to send. */
export async function resolveWithdrawal(id: unknown) {
  const row =
    typeof id === "string" && /^[a-z0-9]{1,64}$/i.test(id)
      ? await prisma.withdrawal.findUnique({ where: { id } })
      : null;
  return (
    row ?? Response.json({ error: "Declaration not found." }, { status: 404 })
  );
}
