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
  if (error.code === "INVALID_OTP")
    return "That code is not right. Check the latest email.";
  if (error.code === "OTP_EXPIRED")
    return "This code has expired. Request a new one.";
  if (error.code === "TOO_MANY_ATTEMPTS")
    return "Too many wrong attempts. Request a new code.";
  if (error.code === "BANNED_USER")
    return (
      "This account has been suspended and cannot sign in." +
      (support ? ` Contact us at ${support}.` : "")
    );
  return fallback;
}
