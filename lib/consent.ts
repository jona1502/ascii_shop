// The consent a customer gives in the cart before paying. No imports, so the
// cart, the checkout route and the tests can load this file directly.

/**
 * The wording next to the checkbox. It may be changed here: checkout hands it
 * to Stripe, the order keeps what applied to it and the mail quotes that.
 * At most 500 characters, the limit of a Stripe metadata value.
 */
export const consentText =
  "I expressly agree that delivery of the digital content begins before the withdrawal period expires. I acknowledge that I lose my right of withdrawal once delivery begins.";

/**
 * Why a checkout request may not go on, or null. The request repeats the
 * wording the cart page showed, so a page from before a change cannot order
 * under words its visitor never saw.
 */
export function consentProblem(body: unknown) {
  const given = (body ?? {}) as { consent?: unknown; consentText?: unknown };
  if (given.consent !== true)
    return "Please confirm that delivery starts immediately and that you thereby lose your right of withdrawal.";
  return given.consentText === consentText
    ? null
    : "The consent text has changed. Reload the page and try again.";
}
