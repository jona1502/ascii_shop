// No imports on purpose, so the tests can load this file directly.

/**
 * Text for a failed auth request. The ban is only reported by the server after
 * a correct password, so naming it reveals nothing about other accounts.
 */
export function authFailure(
  error: { status?: number; code?: string },
  fallback: string,
  support?: string,
) {
  if (error.status === 429) return "Please wait before trying again.";
  if (error.code === "BANNED_USER")
    return (
      "This account has been suspended and cannot sign in." +
      (support ? ` Contact us at ${support}.` : "")
    );
  return fallback;
}
