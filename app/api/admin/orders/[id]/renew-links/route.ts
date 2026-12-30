import { adminRoute } from "@/lib/admin-action";
import { isCustomSale } from "@/lib/custom-order-rules";
import { orderError, resolveOrder } from "@/lib/order-admin";
import { customLinkBlocker, paidBlocker } from "@/lib/order-admin-rules";
import { createSignedLinks } from "@/lib/r2";

/**
 * Creates fresh links without sending a mail. The signed URLs are secrets:
 * they are neither returned nor audited.
 */
export const POST = adminRoute(async ({ request, audit }) => {
  const order = await resolveOrder(request);
  if (order instanceof Response) return order;
  const reason = paidBlocker(order);
  if (reason) return orderError(reason, 409);
  if (isCustomSale(order.items)) return orderError(customLinkBlocker, 409);

  let files: number;
  try {
    files = (await createSignedLinks(order.id)).length;
  } catch (error) {
    console.error("[admin] could not renew download links", {
      orderId: order.id,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return orderError(
      "New links could not be created. Check the storage setup and the order's files.",
      503,
    );
  }

  await audit({
    action: "order.renew_links",
    targetType: "order",
    targetId: order.id,
    after: { files },
  });
  return { ok: true, files };
});
