import { adminRoute } from "@/lib/admin-action";
import { isOpenCustomOrder } from "@/lib/custom-order";
import { sendOrderMail } from "@/lib/email";
import { orderError, resolveOrder } from "@/lib/order-admin";
import { mailBlocker } from "@/lib/order-admin-rules";
import {
  deliverOrderMail,
  resendCustomOrderMail,
} from "@/lib/order-delivery";

/**
 * Sends the confirmation if it never went out, else a mail with fresh
 * download links. An undelivered custom order gets its confirmation without
 * links, see `resendCustomOrderMail`. A failed mail leaves no audit entry.
 */
export const POST = adminRoute(async ({ request, audit }) => {
  const order = await resolveOrder(request);
  if (order instanceof Response) return order;
  const reason = mailBlocker(order);
  if (reason) return orderError(reason, 409);

  let mail: "sent" | "already" | "unpaid";
  try {
    if (await isOpenCustomOrder(order.id)) {
      // No links before the delivery: its confirmation again.
      mail = await resendCustomOrderMail(order.id);
    } else if (order.mailedAt) {
      await sendOrderMail(order.id, true);
      mail = "sent";
    } else {
      mail = await deliverOrderMail(order.id);
    }
  } catch (error) {
    console.error("[admin] order mail failed", {
      orderId: order.id,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return orderError(
      "The email could not be sent. Check the mail and storage setup, then try again.",
      503,
    );
  }
  // The status can change between the check above and the delivery.
  if (mail === "unpaid") return orderError("The order has no downloads.", 409);

  await audit({
    action: "order.resend_mail",
    targetType: "order",
    targetId: order.id,
    after: { mail },
  });
  return { ok: true, mail };
});
