import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getSession } from "./auth";
import { prisma } from "./db";
import { getCatalog } from "./catalog";
import { resolveEntries } from "./catalog-rules";
import { downloadStatuses } from "./order-status";
import type { Prisma } from "@prisma/client";
import type { CartEntry } from "./types";

const cookieName = "shop-cart";
const maxItems = 40;

export class CartError extends Error {}

export function parseCartEntry(value: unknown): CartEntry | null {
  if (
    !value ||
    typeof value !== "object" ||
    !("scene" in value) ||
    typeof value.scene !== "string" ||
    !("package" in value) ||
    typeof value.package !== "string" ||
    !/^[a-z0-9_]{1,48}$/.test(value.scene) ||
    !/^[a-z0-9_]{1,24}$/.test(value.package)
  )
    return null;
  return { scene: value.scene, package: value.package };
}

/**
 * Resolves entries in order against one catalog load (React's `cache` does
 * not dedupe in route handlers). An entry is null unless its scene is LIVE
 * and its pack is sellable: coming soon, draft and archived scenes do not
 * resolve, nor do packs without files or a positive price.
 */
export async function resolveCartEntries(entries: readonly CartEntry[]) {
  if (!entries.length) return [];
  return resolveEntries(await getCatalog(), entries);
}

export async function resolveCartEntry(entry: CartEntry) {
  return (await resolveCartEntries([entry]))[0];
}

function unique(entries: CartEntry[]) {
  return Array.from(
    new Map(entries.map((entry) => [key(entry), entry])).values(),
  );
}

function key(entry: CartEntry) {
  return `${entry.scene}:${entry.package}`;
}

function sign(value: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET fehlt.");
  return createHmac("sha256", secret)
    .update("ascii-shop-cart:")
    .update(value)
    .digest();
}

async function readGuestCart(): Promise<CartEntry[]> {
  const value = (await cookies()).get(cookieName)?.value;
  if (!value || value.length > 4000) return [];
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra !== undefined) return [];
  const actual = Buffer.from(signature, "base64url");
  const expected = sign(payload);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return [];
  try {
    const data: unknown = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    );
    if (!Array.isArray(data)) return [];
    return unique(data.map(parseCartEntry).filter((entry) => entry !== null));
  } catch {
    return [];
  }
}

async function writeGuestCart(entries: CartEntry[]) {
  const jar = await cookies();
  if (!entries.length) {
    jar.delete(cookieName);
    return;
  }
  const payload = Buffer.from(JSON.stringify(entries)).toString("base64url");
  jar.set(cookieName, `${payload}.${sign(payload).toString("base64url")}`, {
    maxAge: 60 * 60 * 24 * 30,
    httpOnly: true,
    sameSite: "lax",
    secure:
      process.env.BETTER_AUTH_URL?.startsWith("https:") ??
      process.env.NODE_ENV === "production",
    path: "/",
  });
}

export async function getCart(): Promise<CartEntry[]> {
  const [session, guest] = await Promise.all([getSession(), readGuestCart()]);
  if (!session) return guest;
  const items = await prisma.cartItem.findMany({
    where: { cart: { userId: session.user.id } },
    select: { scene: true, package: true },
    orderBy: { id: "asc" },
  });
  return unique([...items, ...guest]);
}

export async function getCartCount() {
  return (await getCart()).length;
}

async function ensureCart(tx: Prisma.TransactionClient, userId: string) {
  await tx.cart.createMany({ data: { userId }, skipDuplicates: true });
  return tx.cart.findUniqueOrThrow({ where: { userId }, select: { id: true } });
}

export async function mergeGuestCart() {
  const [session, guest] = await Promise.all([getSession(), readGuestCart()]);
  if (!session || !guest.length) return;
  const resolved = await resolveCartEntries(guest);
  const available = guest.filter((_, index) => resolved[index]);
  await prisma.$transaction(async (tx) => {
    const cart = await ensureCart(tx, session.user.id);
    if (available.length) {
      await tx.cartItem.createMany({
        data: available.map((entry) => ({ cartId: cart.id, ...entry })),
        skipDuplicates: true,
      });
    }
  });
  await writeGuestCart([]);
}

export async function addToCart(entry: CartEntry) {
  if (!(await resolveCartEntry(entry)))
    throw new CartError("This wallpaper pack is not available.");
  const session = await getSession();
  if (session) {
    await mergeGuestCart();
    await prisma.$transaction(async (tx) => {
      const cart = await ensureCart(tx, session.user.id);
      await tx.cartItem.createMany({
        data: { cartId: cart.id, ...entry },
        skipDuplicates: true,
      });
    });
    return;
  }
  const entries = unique([...(await readGuestCart()), entry]);
  if (entries.length > maxItems) throw new CartError("The cart is full.");
  await writeGuestCart(entries);
}

export async function removeFromCart(entry: CartEntry) {
  const [session, guest] = await Promise.all([getSession(), readGuestCart()]);
  if (session) {
    await prisma.cartItem.deleteMany({
      where: { cart: { userId: session.user.id }, ...entry },
    });
  }
  if (guest.some((item) => key(item) === key(entry))) {
    await writeGuestCart(guest.filter((item) => key(item) !== key(entry)));
  }
}

export function isShopOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const shopUrl = process.env.BETTER_AUTH_URL;
  return (
    origin === (shopUrl ? new URL(shopUrl).origin : new URL(request.url).origin)
  );
}

// A webhook cannot change the shopper's cookie. Only reconcile a checkout
// started in this browser, and preserve items added while Stripe was open.
export async function rememberGuestCheckout(sessionId: string) {
  (await cookies()).set("shop-checkout", sessionId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 86400,
    secure: process.env.BETTER_AUTH_URL?.startsWith("https:"),
  });
}

export async function completeGuestCheckout(sessionId: string) {
  const jar = await cookies();
  if (!sessionId || jar.get("shop-checkout")?.value !== sessionId) return false;
  const order = await prisma.order.findUnique({
    where: { stripeSessionId: sessionId, status: { in: [...downloadStatuses] } },
    select: { items: { select: { scene: true, package: true } } },
  });
  if (!order) return false;
  const purchased = new Set(order.items.map(key));
  await writeGuestCart(
    (await readGuestCart()).filter((item) => !purchased.has(key(item))),
  );
  jar.delete("shop-checkout");
  return true;
}
