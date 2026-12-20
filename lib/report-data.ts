import { prisma } from "@/lib/db";
import type { Period } from "@/lib/report-period";
import { capOrders, MAX_REPORT_ORDERS, type ReportOrder } from "@/lib/report";

/**
 * Orders created in the period, oldest first. Thin DB access only. Above
 * MAX_REPORT_ORDERS nothing is returned and `tooLarge` is set.
 */
export async function loadReportOrders(
  period: Period,
): Promise<{ orders: ReportOrder[]; tooLarge: boolean }> {
  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: period.from, lt: period.to } },
    orderBy: { createdAt: "asc" },
    take: MAX_REPORT_ORDERS + 1,
    select: {
      id: true,
      createdAt: true,
      email: true,
      paymentIntentId: true,
      status: true,
      country: true,
      total: true,
      subtotal: true,
      tax: true,
      currency: true,
      refundedAmount: true,
      items: {
        select: { scene: true, package: true, price: true, name: true },
        orderBy: { id: "asc" },
      },
    },
  });
  return capOrders(orders);
}
