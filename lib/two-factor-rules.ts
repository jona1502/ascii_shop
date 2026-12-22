// No imports on purpose, so the tests can load this file directly.

/** Sensitive admin actions ask for the code again after this time. */
export const FRESH_CODE_MS = 15 * 60 * 1000;
/** Failed or pending code attempts per account and window, from any address. */
export const MAX_CODE_ATTEMPTS = 5;
export const ATTEMPT_WINDOW_SECONDS = 15 * 60;
/** The longer cap: without it the short one allows 480 guesses a day, forever. */
export const MAX_DAILY_CODE_ATTEMPTS = 20;
export const DAY_WINDOW_SECONDS = 24 * 60 * 60;

/** How long to wait, rounded up so that waiting that long is enough. */
export function waitText(milliseconds: number) {
  const minutes = Math.max(1, Math.ceil(milliseconds / 60_000));
  if (minutes <= 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  return `${Math.ceil(minutes / 60)} hours`;
}

/**
 * HTTP endpoints of the two-factor plugin, all switched off. The shop calls the
 * plugin server-side from /api/two-factor/*, which checks the Origin, limits
 * attempts per account, refuses reused codes and writes the audit log.
 */
export const twoFactorPluginPaths = [
  "/two-factor/enable",
  "/two-factor/disable",
  "/two-factor/get-totp-uri",
  "/two-factor/verify-totp",
  "/two-factor/send-otp",
  "/two-factor/verify-otp",
  "/two-factor/verify-backup-code",
  "/two-factor/generate-backup-codes",
];

/** The plugin calls that prove the second factor. */
export const secondFactorPaths = [
  "/two-factor/verify-totp",
  "/two-factor/verify-backup-code",
];

export type CodeMethod = "totp" | "backup";

/**
 * "setup": the admin has no confirmed authenticator yet.
 * "code": there is one, but this session never passed it.
 */
export type AdminAccess = "guest" | "forbidden" | "setup" | "code" | "ok";

type GuardedSession = {
  user: { role?: string | null; twoFactorEnabled?: boolean | null };
  session: { twoFactorVerifiedAt?: Date | string | null };
};

export function adminAccess(
  session: GuardedSession | null | undefined,
): AdminAccess {
  if (!session) return "guest";
  if (session.user.role !== "admin") return "forbidden";
  if (session.user.twoFactorEnabled !== true) return "setup";
  return session.session.twoFactorVerifiedAt ? "ok" : "code";
}

export function isFreshCode(
  verifiedAt: Date | string | null | undefined,
  now = new Date(),
) {
  if (!verifiedAt) return false;
  // False for an unreadable date too: the comparison with NaN fails.
  return now.getTime() - new Date(verifiedAt).getTime() <= FRESH_CODE_MS;
}

/** The code as the plugin expects it, or null when it cannot be one. */
export function normaliseCode(method: CodeMethod, input: unknown) {
  if (typeof input !== "string" || input.length > 32) return null;
  const code = input.replace(/\s/g, "");
  if (method === "totp") return /^\d{6}$/.test(code) ? code : null;
  const match = /^([a-zA-Z0-9]{5})-?([a-zA-Z0-9]{5})$/.exec(code);
  return match ? `${match[1]}-${match[2]}` : null;
}
