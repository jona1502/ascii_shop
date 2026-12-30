// Server only: the data behind the account area, see lib/account-library.ts.
import {
  accountQuotaKey,
  accountWindowDays,
  type LibraryOrder,
} from "./account-library";
import { getProductsAnyStatus } from "./catalog";
import { isUnread } from "./custom-chat-rules";
import { prisma } from "./db";
import { maxDownloadsPerLink } from "./download-rules";

/** The newest mail link of a purchase, to see whether it is revoked. */
export const newestLink = {
  orderBy: { createdAt: "desc" },
  take: 1,
  select: { revokedAt: true },
} as const;

/**
 * The orders of the account. A custom order belongs to who asked for it, so it
 * is listed even if its payment was matched to no or another account, and its
 * details are shown to nobody else.
 */
export async function getAccountOrders(userId: string, db = prisma) {
  // An undefined value would drop the condition.
  if (!userId) return [];
  const orders = await db.order.findMany({
    where: { OR: [{ userId }, { customOrder: { is: { userId } } }] },
    orderBy: { createdAt: "desc" },
    include: {
      items: { orderBy: { id: "asc" }, include: { links: newestLink } },
      customOrder: {
        select: {
          id: true,
          userId: true,
          motif: true,
          description: true,
          screen: true,
          status: true,
          lastMessageAt: true,
          customerReadAt: true,
        },
      },
    },
  });
  return orders.map(({ customOrder, ...order }) => ({
    ...order,
    customOrder:
      customOrder?.userId === userId
        ? {
            ...customOrder,
            unread: isUnread(
              customOrder.lastMessageAt,
              customOrder.customerReadAt,
            ),
          }
        : null,
    items: order.items.map(({ links, ...item }) => ({
      ...item,
      linkRevoked: Boolean(links[0]?.revokedAt),
    })),
  }));
}

/** The bought scenes and, for variants, their primary scenes. */
export async function getLibraryProducts(orders: readonly LibraryOrder[]) {
  const bought = orders.flatMap((order) => order.items.map((i) => i.scene));
  const products = await getProductsAnyStatus(bought);
  const primaries = [...products.values()].flatMap(
    (product) => product.variantOf ?? [],
  );
  // Together in one query, so the primaries know their variants.
  return primaries.length
    ? getProductsAnyStatus([...bought, ...primaries])
    : products;
}

/**
 * Counts one account download of a file, false once the limit is reached. One
 * statement, so parallel requests cannot pass it.
 */
export async function consumeAccountDownload(itemId: string, file: string) {
  const now = new Date();
  const reset = new Date(now.getTime() + accountWindowDays * 86_400_000);
  const key = accountQuotaKey(itemId, file);
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "expiresAt")
    VALUES (${key}, 1, ${reset})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."expiresAt" <= ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "expiresAt" = CASE WHEN "RateLimit"."expiresAt" <= ${now} THEN ${reset} ELSE "RateLimit"."expiresAt" END
    WHERE "RateLimit"."expiresAt" <= ${now} OR "RateLimit"."count" < ${maxDownloadsPerLink}
    RETURNING "count"`;
  return rows.length > 0;
}
