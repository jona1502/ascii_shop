/** Pure helpers for the admin health page. Nothing here prints secret values. */

export { stripeKeyMode, type StripeMode } from "./stripe-mode.ts";

/** Names of variables that are unset or empty. */
export function missingVars(
  env: Record<string, string | undefined>,
  names: string[],
) {
  return names.filter((name) => !env[name]);
}

export type CheckResult = {
  status: "ok" | "error";
  /** Short, safe text. Never contains error messages from providers. */
  detail: string;
  ms: number;
};

/**
 * Runs a check with a deadline. A thrown error or a timeout becomes an
 * "error" result; the original error message is never passed on because
 * provider errors can echo credentials.
 */
export async function runCheck(
  check: () => Promise<string>,
  timeoutMs: number,
): Promise<CheckResult> {
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const detail = await Promise.race([
      check(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new TimeoutError()), timeoutMs);
      }),
    ]);
    return { status: "ok", detail, ms: Date.now() - start };
  } catch (error) {
    return {
      status: "error",
      detail:
        error instanceof TimeoutError
          ? `Timed out after ${timeoutMs} ms`
          : "Check failed",
      ms: Date.now() - start,
    };
  } finally {
    clearTimeout(timer);
  }
}

class TimeoutError extends Error {}

/** Answer of the public /api/health: no detail leaves the server. */
export function healthReply(result: CheckResult) {
  const ok = result.status === "ok";
  return { status: ok ? 200 : 503, body: { ok } };
}
