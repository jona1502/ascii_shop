// Server only: the first-order code of the cart, who may use it, and the
// Checkout Sessions that carry it.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import type { getSession } from "./auth";
import { prisma } from "./db";
import { isCode, openSessions } from "./discount-code-rules";
import { findFirstOrderCode } from "./discount-codes";
import { earlierOrderWhere } from "./order-status";
import { consume } from "./rate-limit";
import type { Settings } from "./settings-rules";
import { checkoutSource, getStripe } from "./stripe";

type Account = Awaited<ReturnType<typeof getSession>>;

const cookieName = "shop-code";
/** Stripe's shortest life of a Checkout Session, with a margin. */
const sessionSeconds = 31 * 60;

const sign = (value: string) =>
  createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "")
    .update("ascii-shop-code:")
    .update(value)
    .digest("base64url");

/**
 * Keeps the applied code. Signed, so that only codes that passed the rate
 * limited route are ever looked up again.
 */
export async function rememberCode(code: string) {
  (await cookies()).set(cookieName, `${code}.${sign(code)}`, {
    maxAge: 60 * 60 * 24,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.BETTER_AUTH_URL?.startsWith("https:"),
    path: "/",
  });
}

export async function forgetCode() {
  (await cookies()).delete(cookieName);
}

async function appliedCode() {
  const value = (await cookies()).get(cookieName)?.value ?? "";
  const [code, signature = ""] = value.split(".");
  if (!isCode(code)) return null;
  const expected = Buffer.from(sign(code));
  const actual = Buffer.from(signature);
  return actual.length === expected.length && timingSafeEqual(actual, expected)
    ? code
    : null;
}

export type CartCode =
  | { state: "ok"; code: string; couponId: string; percent: number; userId: string }
  | { state: "sign_in" | "not_first" | "invalid" | "unavailable"; code: string };

/** The applied code and whether this visitor may use it now, or null. */
export async function cartCode(
  settings: Settings,
  account: Account,
): Promise<CartCode | null> {
  if (!settings.promotionCodes) return null;
  const code = await appliedCode();
  if (!code) return null;
  try {
    const found = await findFirstOrderCode(code);
    if (!found) return { state: "invalid", code };
    if (!account?.user.emailVerified) return { state: "sign_in", code };
    const earlier = await prisma.order.findFirst({
      where: earlierOrderWhere(account.user.id, account.user.email),
      select: { id: true },
    });
    if (earlier) return { state: "not_first", code };
    return {
      state: "ok",
      code,
      couponId: found.id,
      percent: found.percent,
      userId: account.user.id,
    };
  } catch (error) {
    console.warn("[first-order] the code could not be checked", {
      error: error instanceof Error ? error.name : "Unknown error",
    });
    return { state: "unavailable", code };
  }
}

/** A refusal with a message for the customer. */
export class FirstOrderError extends Error {}

/**
 * Runs `create` while this customer holds no other first-order discount: one
 * request at a time, and every earlier open session with the discount is
 * expired first. So at most one such session can be paid.
 */
export async function withFirstOrderSession<T>(
  userId: string,
  create: (expiresAt: number) => Promise<T>,
) {
  const key = `first-order:checkout:${sign(userId)}`;
  // The window frees the lock of a request that died.
  if (!(await consume(key, { limit: 1, windowMs: 60_000 })))
    throw new FirstOrderError(
      "A checkout is already starting. Please try again in a minute.",
    );
  try {
    const stripe = getStripe();
    const now = Math.floor(Date.now() / 1000);
    const recent = await stripe.checkout.sessions
      .list({ created: { gte: now - sessionSeconds - 60 }, limit: 100 })
      .autoPagingToArray({ limit: 1000 });
    const { ordered, expire } = openSessions(recent, userId, checkoutSource);
    if (ordered)
      throw new FirstOrderError(
        "You have just ordered, so the first-order code no longer applies. Remove it to continue.",
      );
    // Throws if a session was completed in this moment: then nothing is made.
    for (const id of expire) await stripe.checkout.sessions.expire(id);
    return await create(now + sessionSeconds);
  } finally {
    await prisma.rateLimit.deleteMany({ where: { key } });
  }
}
