import { isAdmin } from "@/lib/admin";
import { getAuth, getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  auditTwoFactor,
  claimCode,
  clearAttempts,
  fail,
  pendingSignInUser,
  takeAttempt,
  twoFactorRoute,
} from "@/lib/two-factor";
import { MAX_CODE_ATTEMPTS, normaliseCode } from "@/lib/two-factor-rules";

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
  const setup = Boolean(session && !session.user.twoFactorEnabled);
  if (setup && method !== "totp") {
    return fail("Confirm the setup with a code from your app.", 400);
  }

  const limit = `2fa:${user.id}`;
  const attempt = await takeAttempt(limit);
  if (!attempt) {
    return fail("Too many attempts. Wait 15 minutes and try again.", 429);
  }
  // Only the first failure and the block are logged, not every guess.
  async function failed(message: string, status: number) {
    if (attempt === 1) await auditTwoFactor(request, user!, "failed");
    if (attempt === MAX_CODE_ATTEMPTS) {
      await auditTwoFactor(request, user!, "blocked");
    }
    return fail(message, status);
  }

  const claim = method === "totp" ? await claimCode(user.id, code) : null;
  if (claim && !claim.claimed) {
    return failed("This code was already used. Wait for the next one.", 401);
  }

  const input = { body: { code }, headers: request.headers, asResponse: true } as const;
  const { api } = getAuth();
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
  await clearAttempts(limit);

  if (session) {
    // At the setup the plugin replaces this session with a marked one.
    await prisma.session.updateMany({
      where: { id: session.session.id },
      data: { twoFactorVerifiedAt: new Date() },
    });
  }
  let backupCodes: string[] | undefined;
  if (setup) {
    // Sessions from before the setup never saw the code.
    await prisma.session.deleteMany({
      where: { userId: user.id, twoFactorVerifiedAt: null },
    });
    await auditTwoFactor(request, user, "enabled");
    const stored = await api.viewBackupCodes({ body: { userId: user.id } });
    backupCodes = stored.backupCodes;
  }
  if (method === "backup") {
    const stored = await api.viewBackupCodes({ body: { userId: user.id } });
    await auditTwoFactor(request, user, "backup-code", {
      remainingBackupCodes: stored.backupCodes.length,
    });
  }

  const result = Response.json({ ok: true, backupCodes });
  for (const cookie of response.headers.getSetCookie()) {
    result.headers.append("set-cookie", cookie);
  }
  result.headers.set("cache-control", "no-store");
  return result;
});
