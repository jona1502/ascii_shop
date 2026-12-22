import { isAdmin } from "@/lib/admin";
import { getAuth, getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  auditTwoFactor,
  bestEffort,
  claimCode,
  clearCodeAttempts,
  discardUnconfirmedFactor,
  fail,
  pendingSignInUser,
  takeCodeAttempt,
  twoFactorRoute,
} from "@/lib/two-factor";
import {
  MAX_CODE_ATTEMPTS,
  MAX_DAILY_CODE_ATTEMPTS,
  normaliseCode,
  waitText,
} from "@/lib/two-factor-rules";

export const runtime = "nodejs";

const EXPIRED = "Your sign-in has expired. Sign in again.";

const pluginErrors: Record<string, [message: string, status: number]> = {
  INVALID_CODE: ["Wrong code.", 401],
  INVALID_BACKUP_CODE: ["Wrong or already used backup code.", 401],
  INVALID_TWO_FACTOR_COOKIE: [EXPIRED, 401],
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: [EXPIRED, 401],
  ACCOUNT_TEMPORARILY_LOCKED: ["Too many attempts. Try again later.", 429],
  TOTP_NOT_ENABLED: ["Start the setup again.", 409],
};

/**
 * Checks an app or backup code, in three situations: after the password at
 * sign-in (no session yet), in an admin session that has not passed it or has
 * to show it again, and to confirm the setup.
 * Body: { code, method?: "totp" | "backup" }
 */
export const POST = twoFactorRoute(async (request, body) => {
  const method = body.method === "backup" ? "backup" : "totp";
  const code = normaliseCode(method, body.code);
  if (!code) {
    return fail(
      method === "totp"
        ? "Enter the 6-digit code."
        : "Enter a backup code like aB3de-9Fgh1.",
      400,
    );
  }

  const session = await getSession();
  // Customers have nothing to do here.
  if (session && !isAdmin(session.user)) return fail("Not found.", 404);
  const user = session?.user ?? (await pendingSignInUser(request.headers));
  if (!user) return fail(EXPIRED, 401);
  if (await discardUnconfirmedFactor(user.id)) {
    await auditTwoFactor(request, user, "setup-discarded");
    return fail(
      session
        ? "The setup was not finished. Reload the page to start it again."
        : "The setup was not finished. Sign in again to set it up.",
      409,
    );
  }
  const setup = Boolean(session && !session.user.twoFactorEnabled);
  if (setup && method !== "totp") {
    return fail("Confirm the setup with a code from your app.", 400);
  }
  const { api } = getAuth();
  const storedCodes = async () =>
    (await api.viewBackupCodes({ body: { userId: user.id } })).backupCodes;
  // Read before the confirmation: it cannot be repeated, so a failure after it
  // would lose the codes for good.
  let backupCodes: string[] | undefined;
  if (setup) {
    const pending = await prisma.twoFactor.count({
      where: { userId: user.id },
    });
    if (!pending) return fail("Start the setup again.", 409);
    backupCodes = await storedCodes();
  }

  const attempt = await takeCodeAttempt(user.id);
  if (!attempt.inWindow) {
    return fail(
      `Too many attempts. Wait ${waitText(attempt.waitMs)} and try again.`,
      429,
    );
  }
  // Only the first failure and the blocks are logged, not every guess.
  async function failed(message: string, status: number) {
    if (attempt.inWindow === 1) await auditTwoFactor(request, user!, "failed");
    if (attempt.inWindow === MAX_CODE_ATTEMPTS) {
      await auditTwoFactor(request, user!, "blocked");
    }
    if (attempt.inDay === MAX_DAILY_CODE_ATTEMPTS) {
      await auditTwoFactor(request, user!, "blocked-day");
    }
    return fail(message, status);
  }

  const claim = method === "totp" ? await claimCode(user.id, code) : null;
  if (claim && !claim.claimed) {
    return failed("This code was already used. Wait for the next one.", 401);
  }

  const input = { body: { code }, headers: request.headers, asResponse: true } as const;
  const response = await (method === "totp"
    ? api.verifyTOTP(input)
    : api.verifyBackupCode(input));
  if (!response.ok) {
    await claim?.release();
    const error: { code?: string } = await response.json().catch(() => ({}));
    const [message, status] = pluginErrors[error.code ?? ""] ?? [
      "The code could not be checked. Try again.",
      400,
    ];
    return failed(message, status);
  }
  if (session && !setup) {
    await prisma.session.updateMany({
      where: { id: session.session.id },
      data: { twoFactorVerifiedAt: new Date() },
    });
  }
  await bestEffort("clearing the limits", () => clearCodeAttempts(user.id));
  if (setup) {
    // The plugin has replaced this session with a marked one. Sessions from
    // before the setup never saw the code; the guards refuse them anyway.
    await bestEffort("ending other sessions", () =>
      prisma.session.deleteMany({
        where: { userId: user.id, twoFactorVerifiedAt: null },
      }),
    );
    await bestEffort("the audit entry", () =>
      auditTwoFactor(request, user, "enabled"),
    );
  }
  if (method === "backup") {
    await bestEffort("the audit entry", async () =>
      auditTwoFactor(request, user, "backup-code", {
        remainingBackupCodes: (await storedCodes()).length,
      }),
    );
  }

  const result = Response.json({ ok: true, backupCodes });
  for (const cookie of response.headers.getSetCookie()) {
    result.headers.append("set-cookie", cookie);
  }
  result.headers.set("cache-control", "no-store");
  return result;
});
