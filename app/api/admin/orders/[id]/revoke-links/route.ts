import { adminRoute } from "@/lib/admin-action";
import { prisma } from "@/lib/db";
import { resolveOrder } from "@/lib/order-admin";
import { lockDownloadLinks } from "@/lib/r2";

/**
 * Ends every link of the order, whatever its status. New links can be created
 * afterwards.
 */
export const POST = adminRoute(async ({ request, audit }) => {
  const order = await resolveOrder(request);
  if (order instanceof Response) return order;

  const links = await prisma.$transaction(async (tx) => {
    await lockDownloadLinks(tx, order.id);
    const now = new Date();
    const { count } = await tx.downloadLink.updateMany({
      where: {
        orderItem: { orderId: order.id },
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { revokedAt: now },
    });
    await audit(
      {
        action: "order.revoke_links",
        targetType: "order",
        targetId: order.id,
        after: { links: count },
      },
      tx,
    );
    return count;
  });
  return { ok: true, links };
});
