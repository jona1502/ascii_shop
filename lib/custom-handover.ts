// Server only: the delivery of a custom order. Its pack is already in the
// private bucket (scripts/publish-scene --private). Delivering registers it as
// a private product, which is never for sale, and sends the download mail.
import type { Prisma } from "@prisma/client";
import type { AuditClient, AuditEntry } from "@/lib/admin-action";
import { checkUploadedObject, objectKey } from "@/lib/catalog-upload";
import { moveStatus } from "@/lib/custom-order";
import { customItemName, customScene } from "@/lib/custom-order-rules";
import { isRemovedAddress } from "@/lib/customer-rules";
import { prisma } from "@/lib/db";
import { deliverOrderMail } from "@/lib/order-delivery";
import { canDownload } from "@/lib/order-status";
import { packFileNames } from "@/lib/pack-files";
import { headObject, type ObjectState } from "@/lib/r2-admin";

/**
 * Every product needs a category. The private ones share a hidden one, which
 * the shop never lists: it is hidden and none of its products is visible. The
 * admin cannot delete it while it holds one.
 */
const privateCategory = {
  slug: "custom-orders",
  name: "Custom orders",
  hidden: true,
  sortOrder: 1000,
};

const description = "Made to order. A private package, never for sale.";

/** Everything that reaches outside, replaced by the tests. */
export type HandoverDeps = {
  db: typeof prisma;
  head: (key: string) => Promise<ObjectState>;
  mail: (orderId: string) => ReturnType<typeof deliverOrderMail>;
};

const defaultDeps = (): HandoverDeps => ({
  db: prisma,
  head: headObject,
  mail: deliverOrderMail,
});

export type PackFile = { name: string; size?: number; problem?: string };

const problems = {
  missing: "Missing",
  error: "Storage could not be checked",
  "not-configured": "Storage is not configured",
} as const;

/** The expected files of an order as they are in the private bucket now. */
export async function packState(
  customOrderId: string,
  head: HandoverDeps["head"] = headObject,
): Promise<PackFile[]> {
  const slug = customScene(customOrderId);
  return Promise.all(
    packFileNames(slug).map(async (name) => {
      const object = await head(objectKey(slug, name));
      if (object.state !== "present")
        return { name, problem: problems[object.state] };
      const problem = checkUploadedObject(name, object);
      return { name, size: object.size, ...(problem && { problem }) };
    }),
  );
}

export const deliveryOrderSelect = {
  status: true,
  stripeSessionId: true,
  email: true,
  items: { select: { scene: true, package: true } },
} satisfies Prisma.OrderSelect;

/** Why the files of an order may not go out, or null. */
export function handoverBlocker(customOrder: {
  id: string;
  order: Prisma.OrderGetPayload<{ select: typeof deliveryOrderSelect }> | null;
}) {
  const { id, order } = customOrder;
  if (!order) return "This order is not paid.";
  if (!canDownload(order))
    return "The payment is missing, refunded or disputed, or it was a test payment in a live shop.";
  if (isRemovedAddress(order.email))
    return "The customer was anonymized. Refund the order instead.";
  const scene = customScene(id);
  if (!order.items.some((i) => i.scene === scene && i.package === "komplett"))
    return "The order holds no item for these files.";
  return null;
}

export type HandoverResult =
  | { ok: true; mail: "sent" | "already" | "unpaid" | "failed" }
  | { ok: false; status: number; error: string; needsConfirm?: boolean };

const refuse = (error: string, status = 409) =>
  ({ ok: false, status, error }) as const;

/**
 * Delivers the pack of one order, safe to repeat: a delivered order only gets
 * its files registered again and the mail if it never went out. `confirm` is
 * needed while the customer has not approved.
 */
export async function deliverCustomOrder(
  { customOrderId, confirm }: { customOrderId: string; confirm?: boolean },
  audit: (entry: AuditEntry, db?: AuditClient) => Promise<void>,
  deps: HandoverDeps = defaultDeps(),
): Promise<HandoverResult> {
  if (!customOrderId) return refuse("Custom order not found.", 404);
  const exists = await deps.db.customOrder.findFirst({
    where: { id: customOrderId, status: { not: "DRAFT" } },
    select: { id: true },
  });
  if (!exists) return refuse("Custom order not found.", 404);

  const files = await packState(customOrderId, deps.head);
  const bad = files.filter((file) => file.problem);
  if (bad.length)
    return refuse(
      `Not ready: ${bad.map((f) => `${f.name} (${f.problem})`).join(", ")}.`,
    );
  const names = files.map((file) => file.name);
  const slug = customScene(customOrderId);

  const done = await deps.db.$transaction(async (tx) => {
    // First a write: it locks the row, so parallel deliveries take turns.
    await tx.customOrder.updateMany({
      where: { id: customOrderId },
      data: { updatedAt: new Date() },
    });
    const current = await tx.customOrder.findUnique({
      where: { id: customOrderId },
      select: {
        id: true,
        status: true,
        priceCents: true,
        orderId: true,
        order: { select: deliveryOrderSelect },
      },
    });
    if (!current?.orderId) return refuse("This order is not paid.");
    const blocked = handoverBlocker(current);
    if (blocked) return refuse(blocked);
    const from = current.status;
    if (from !== "APPROVED" && from !== "DELIVERED" && confirm !== true)
      return {
        ...refuse("The customer has not approved yet. Confirm the delivery."),
        needsConfirm: true,
      };

    let product = await tx.product.findUnique({
      where: { customOrderId },
      select: { id: true },
    });
    if (!product) {
      const category = await tx.category.upsert({
        where: { slug: privateCategory.slug },
        create: privateCategory,
        update: {},
      });
      const last = await tx.product.findFirst({
        orderBy: { sortOrder: "desc" },
        select: { sortOrder: true },
      });
      product = await tx.product.create({
        data: {
          slug,
          name: customItemName,
          description,
          categoryId: category.id,
          status: "DRAFT",
          price: current.priceCents,
          sortOrder: (last?.sortOrder ?? -1) + 1,
          customOrderId,
        },
        select: { id: true },
      });
    }
    const productId = product.id;
    await tx.productFile.deleteMany({
      where: { productId, key: { notIn: names } },
    });
    await tx.productFile.createMany({
      data: names.map((key, sortOrder) => ({ productId, key, sortOrder })),
      skipDuplicates: true,
    });

    if (from !== "DELIVERED") {
      // The row is locked, so only a move that is not allowed fails here.
      if (
        !(await moveStatus(
          { customOrderId, from, to: "DELIVERED", actor: "shop" },
          tx,
        ))
      )
        throw new Error("The custom order could not be delivered.");
      await audit(
        {
          action: "custom_order.deliver",
          targetType: "customOrder",
          targetId: customOrderId,
          before: { status: from },
          after: {
            status: "DELIVERED",
            files: files.map(({ name, size }) => ({ name, size: size ?? 0 })),
          },
        },
        tx,
      );
    }
    return { ok: true as const, orderId: current.orderId };
  });
  if (!done.ok) return done;

  // After the commit: the order stays delivered when the mail fails.
  try {
    return { ok: true, mail: await deps.mail(done.orderId) };
  } catch (error) {
    console.error("[custom] download mail failed", {
      customOrderId,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return { ok: true, mail: "failed" };
  }
}
