// What the account offers for download, and whom it refuses. No `@/` imports,
// so the tests load this file directly.
import { customOrderIdOf } from "./custom-order-rules.ts";
import { canDownload } from "./order-status.ts";
import { packDownloads, type PackDownloadGroup } from "./pack-files.ts";
import type { StripeEnv } from "./stripe-mode.ts";
import type { OrderStatus } from "@prisma/client";
import type { Product } from "./types.ts";

/**
 * Account downloads do not expire. The limit per file and purchase
 * (`maxDownloadsPerLink`) counts within this many days instead.
 */
export const accountWindowDays = 30;

/** The counter in `RateLimit`: per purchase and file, not per link. */
export function accountQuotaKey(orderItemId: string, file: string) {
  return `account-download:${orderItemId}:${file}`;
}

/** The end of an order number, enough to tell orders apart in a list. */
export function orderReference(orderId: string) {
  return orderId.slice(-8).toUpperCase();
}

type AccessOrder = {
  status: OrderStatus;
  stripeSessionId: string;
  downloadsRevokedAt: Date | null;
};

/**
 * Why the account may not hand out a purchase, or null. `linkRevoked` says
 * that the newest mail link of the purchase is revoked, which also catches a
 * revocation by an image that does not know `downloadsRevokedAt`.
 */
export function accountRefusal(
  order: AccessOrder,
  linkRevoked: boolean,
  env: StripeEnv = process.env,
): "forbidden" | "revoked" | null {
  if (!canDownload(order, env)) return "forbidden";
  return order.downloadsRevokedAt || linkRevoked ? "revoked" : null;
}

export type LibraryOrder = AccessOrder & {
  createdAt: Date;
  items: {
    id: string;
    scene: string;
    package: string;
    linkRevoked: boolean;
  }[];
};

export type LibraryScene = {
  slug: string;
  /** Label in the variant switch, e.g. "Night". */
  label: string;
  name: string;
  itemId: string;
  groups: PackDownloadGroup[];
};

export type LibraryCard = {
  /** Slug of the primary scene. */
  slug: string;
  name: string;
  scenes: LibraryScene[];
};

/**
 * One card per bought scene, variants of a group together, newest purchase
 * first. `products` must hold the bought scenes and their primary scenes.
 */
export function libraryCards(
  orders: readonly LibraryOrder[],
  products: ReadonlyMap<string, Product>,
  env: StripeEnv = process.env,
): LibraryCard[] {
  // The newest purchase that may be downloaded stands for its scene.
  const bought = new Map<string, { itemId: string; package: string }>();
  const newestFirst = [...orders].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  );
  for (const order of newestFirst)
    for (const item of order.items)
      if (
        !bought.has(item.scene) &&
        // Its files are in the chat of the order.
        !customOrderIdOf(item.scene) &&
        !accountRefusal(order, item.linkRevoked, env)
      )
        bought.set(item.scene, { itemId: item.id, package: item.package });

  const primaryOf = (slug: string) => products.get(slug)?.variantOf ?? slug;
  const cards = new Map<string, string[]>();
  for (const slug of bought.keys()) {
    const primary = primaryOf(slug);
    cards.set(primary, [...(cards.get(primary) ?? []), slug]);
  }

  return Array.from(cards, ([slug, owned]) => {
    const primary = products.get(slug);
    const variants = primary?.variants ?? [];
    // In the order of the variant switch of the shop.
    const position = (scene: string) =>
      variants.findIndex((variant) => variant.slug === scene);
    const scenes = owned
      .sort((a, b) => position(a) - position(b))
      .map((scene) => {
        const product = products.get(scene);
        const purchase = bought.get(scene)!;
        const files = product?.packages.find(
          (pack) => pack.id === purchase.package,
        )?.files;
        return {
          slug: scene,
          label: variants[position(scene)]?.label ?? "",
          name: product?.name ?? scene,
          itemId: purchase.itemId,
          groups: packDownloads(files ?? []),
        };
      });
    return {
      slug,
      name:
        scenes.length > 1 ? (primary?.groupName ?? scenes[0].name) : scenes[0].name,
      scenes,
    };
  });
}
