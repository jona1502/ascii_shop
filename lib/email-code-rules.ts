// No imports on purpose, so the tests can load this file directly.
/** The code that confirms an email address. */
export const codeRules = {
  length: 6,
  expiresInSeconds: 10 * 60,
  /** Wrong tries per code, then a new one is needed. */
  attempts: 5,
  /** How long the page waits before it offers to send another one. */
  resendAfterSeconds: 30,
};

/** What was typed or pasted, without the spaces mail programs add. */
export const codeDigits = (input: string) =>
  input.replace(/\D/g, "").slice(0, codeRules.length);
