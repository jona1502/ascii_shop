// Server only: the shared parts of the /api/two-factor/* routes.
import { createHash } from "node:crypto";
import { parseJsonObject, clientIp } from "@/lib/admin-request";
import { getAuth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { hasShopOrigin } from "@/lib/origin";
import {
  ATTEMPT_WINDOW_SECONDS,
  DAY_WINDOW_SECONDS,
  MAX_CODE_ATTEMPTS,
  MAX_DAILY_CODE_ATTEMPTS,
} from "@/lib/two-factor-rules";

const USED_CODE_PREFIX = "2fa-used:";
/** Longer than the 90 seconds in which the plugin accepts an app code. */
const USED_CODE_MS = 2 * 60 * 1000;

export function fail(message: string, status: number, headers?: HeadersInit) {
  return Response.json({ error: message }, { status, headers });
}

/** Origin check, JSON body and a generic answer for unexpected errors. */
export function twoFactorRoute(
  handler: (request: Request, body: Record<string, unknown>) => Promise<Response>,
) {
  return async (request: Request) => {
    try {
      if (!hasShopOrigin(request)) return fail("Invalid origin.", 403);
      const body = parseJsonObject(await request.text());
      if (!body) return fail("Invalid JSON body.", 400);
      return await handler(request, body);
    } catch (error) {
      // Only the message: the request holds a password or a code.
      console.error(
        "[two-factor] request failed",
        error instanceof Error ? error.message : "Unknown error",
      );
      return fail("Something went wrong.", 500);
    }
  };
}

/**
 * Counts one attempt against the account, whatever address it comes from.
 * Returns the number within the window, or 0 when the limit is used up.
 */
export async function takeAttempt(
  key: string,
  max = MAX_CODE_ATTEMPTS,
  windowSeconds = ATTEMPT_WINDOW_SECONDS,
) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + windowSeconds * 1000);
  const [row] = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "expiresAt")
    VALUES (${key}, 1, ${expiresAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."expiresAt" <= ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "expiresAt" = CASE WHEN "RateLimit"."expiresAt" <= ${now} THEN ${expiresAt} ELSE "RateLimit"."expiresAt" END
    WHERE "RateLimit"."expiresAt" <= ${now} OR "RateLimit"."count" < ${max}
    RETURNING "count"`;
  return row?.count ?? 0;
}

export async function clearAttempts(key: string) {
  await prisma.rateLimit.deleteMany({ where: { key } });
}

/** The two counters for app and backup codes alike. */
function codeKeys(userId: string) {
  return { short: `2fa:${userId}`, day: `2fa-day:${userId}` };
}

/**
 * Counts one code attempt against both limits. Refused attempts do not count
 * for the day. `waitMs` says how long the account stays blocked.
 */
export async function takeCodeAttempt(userId: string) {
  const { short, day } = codeKeys(userId);
  const inWindow = await takeAttempt(short);
  const inDay = inWindow
    ? await takeAttempt(day, MAX_DAILY_CODE_ATTEMPTS, DAY_WINDOW_SECONDS)
    : 0;
  if (inWindow && inDay) return { inWindow, inDay, waitMs: 0 };
  const rows = await prisma.rateLimit.findMany({
    where: { key: { in: [short, day] } },
  });
  // A used-up day outlasts the short window, so it decides the wait.
  const block =
    rows.find(
      (row) => row.key === day && row.count >= MAX_DAILY_CODE_ATTEMPTS,
    ) ?? rows.find((row) => row.key === short);
  const waitMs = block ? block.expiresAt.getTime() - Date.now() : 0;
  return { inWindow: 0, inDay: 0, waitMs };
}

/** A right code: both counters start over. */
export async function clearCodeAttempts(userId: string) {
  const { short, day } = codeKeys(userId);
  await prisma.rateLimit.deleteMany({ where: { key: { in: [short, day] } } });
}

/**
 * Marks an app code as used, so whoever watched it being typed cannot use it
 * again. False when it already was. `release` undoes the claim of a wrong code.
 */
export async function claimCode(userId: string, code: string) {
  const key =
    USED_CODE_PREFIX +
    createHash("sha256").update(`${userId}:${code}`).digest("hex");
  const now = new Date();
  await prisma.rateLimit.deleteMany({
    where: { key: { startsWith: USED_CODE_PREFIX }, expiresAt: { lte: now } },
  });
  const { count } = await prisma.rateLimit.createMany({
    data: [{ key, count: 1, expiresAt: new Date(now.getTime() + USED_CODE_MS) }],
    skipDuplicates: true,
  });
  return {
    claimed: count === 1,
    release: () => clearAttempts(key),
  };
}

/**
 * The plugin enables the account before it marks the factor as confirmed. A
 * server that stops in between leaves a sign-in that no code can finish. Such a
 * factor is dropped, so the setup starts over. A confirmed one never matches.
 */
export async function discardUnconfirmedFactor(userId: string) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.twoFactor.deleteMany({
      where: { userId, verified: false, user: { twoFactorEnabled: true } },
    });
    if (count) {
      await tx.user.update({
        where: { id: userId },
        data: { twoFactorEnabled: false },
      });
    }
    return count > 0;
  });
}

/**
 * Bookkeeping after an accepted code. The code cannot be taken back, so a
 * failure here is logged and must not swallow the answer.
 */
export async function bestEffort(task: string, run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    console.error(
      `[two-factor] ${task} failed`,
      error instanceof Error ? error.message : "Unknown error",
    );
  }
}

export async function auditTwoFactor(
  request: Request,
  user: { id: string; email: string },
  action: string,
  after?: { remainingBackupCodes: number },
) {
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      actorEmail: user.email,
      action: `two-factor.${action}`,
      targetType: "user",
      targetId: user.id,
      after,
      ip: clientIp(request.headers),
    },
  });
}

/**
 * The user whose password was right and who still owes the code, taken from the
 * challenge cookie of the plugin. The plugin checks its signature itself; this
 * only says whom to count the attempt against.
 */
export async function pendingSignInUser(requestHeaders: Headers) {
  const context = await getAuth().$context;
  const prefix = `${context.createAuthCookie("two_factor").name}=`;
  const cookie = requestHeaders
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  if (!cookie) return null;
  let value: string;
  try {
    value = decodeURIComponent(cookie.slice(prefix.length));
  } catch {
    return null;
  }
  const identifier = value.slice(0, value.lastIndexOf("."));
  if (!identifier.startsWith("2fa-")) return null;
  const record =
    await context.internalAdapter.findVerificationValue(identifier);
  if (!record || new Date(record.expiresAt) <= new Date()) return null;
  return context.internalAdapter.findUserById(record.value);
}
