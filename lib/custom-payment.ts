// Server only: what the payment of a custom order does to its draft. Called by
// the Stripe webhook inside the transaction that stores the order.
import type { OrderStatus } from "@prisma/client";
import { moveStatus } from "@/lib/custom-order";
import { customOrderIdOf } from "@/lib/custom-order-rules";
import type { prisma } from "@/lib/db";
import type { CustomPaymentProblem } from "@/lib/notify-rules";

export type CustomPayment = {
  orderId: string;
  status: OrderStatus;
  scene: string;
  /** Paid for the item, and for the whole order. */
  price: number;
  total: number;
};

/**
 * Opens the draft behind a paid order. Anything but "opened", "replay" and
 * "refunded" needs the operator: the money is recorded, but no job is open.
 */
export async function openCustomOrder(
  tx: Pick<typeof prisma, "customOrder">,
  { orderId, status, scene, price, total }: CustomPayment,
): Promise<"opened" | "replay" | "refunded" | CustomPaymentProblem> {
  const id = customOrderIdOf(scene);
  const draft = id
    ? await tx.customOrder.findUnique({
        where: { id },
        select: { orderId: true, priceCents: true },
      })
    : null;
  if (!id || !draft) return "gone";
  if (draft.orderId === orderId) return "replay";
  if (draft.orderId) return "linked";
  if (price !== draft.priceCents || total !== draft.priceCents) return "amount";
  if (status === "REFUNDED") return "refunded";
  const opened = await moveStatus(
    {
      customOrderId: id,
      from: "DRAFT",
      to: "IN_PROGRESS",
      actor: "webhook",
      orderId,
    },
    tx,
  );
  return opened ? "opened" : "linked";
}
