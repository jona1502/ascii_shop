import { createHash } from "node:crypto";
import { clientIp } from "@/lib/admin-request";
import { getSession } from "@/lib/auth";
import { isShopOrigin } from "@/lib/cart";
import {
  isCode,
  normalizeCode,
  unknownCodeMessage,
} from "@/lib/discount-code-rules";
import { findFirstOrderCode } from "@/lib/discount-codes";
import { forgetCode, rememberCode } from "@/lib/first-order";
import { networkOf } from "@/lib/page-view-rules";
import { consume } from "@/lib/rate-limit";
import { loadSettings } from "@/lib/settings";

const windowMs = 15 * 60 * 1000;
const fail = (error: string, status: number) =>
  Response.json({ error }, { status });

/** Guessing is limited per network, per account and over all. */
async function allowed(request: Request, userId: string | undefined) {
  const ip = clientIp(request.headers);
  const bucket = (value: string) =>
    "first-order:try:" + createHash("sha256").update(value).digest("hex");
  return (
    (await consume(bucket(`net:${ip ? networkOf(ip) : "unknown"}`), {
      limit: 10,
      windowMs,
    })) &&
    (!userId ||
      (await consume(bucket(`user:${userId}`), { limit: 10, windowMs }))) &&
    (await consume(bucket("all"), { limit: 300, windowMs }))
  );
}

/** Applies a first-order code to the cart. */
export async function POST(request: Request) {
  if (!isShopOrigin(request)) return fail("Invalid origin.", 403);
  if (!(await loadSettings()).promotionCodes)
    return fail(unknownCodeMessage, 404);
  const body = (await request.json().catch(() => null)) as {
    code?: unknown;
  } | null;
  const code = normalizeCode(body?.code);
  const session = await getSession();
  if (!(await allowed(request, session?.user.id)))
    return fail("Too many attempts. Please try again later.", 429);
  if (!isCode(code)) return fail(unknownCodeMessage, 404);
  try {
    if (!(await findFirstOrderCode(code)))
      return fail(unknownCodeMessage, 404);
  } catch {
    return fail("The code cannot be checked right now. Try again later.", 503);
  }
  await rememberCode(code);
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!isShopOrigin(request)) return fail("Invalid origin.", 403);
  await forgetCode();
  return Response.json({ ok: true });
}
