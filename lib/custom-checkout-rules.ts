// Pure rules of paying for a custom order. Only imports of other pure files, so
// the tests load this file directly.
import { customConsentText } from "./custom-order-rules.ts";

/** How long a payment page can be paid. Stripe's minimum is 30 minutes. */
export const customSessionSeconds = 60 * 60;

/** As `consentProblem` of the cart, for the wording of custom orders. */
export function customConsentProblem(body: unknown) {
  const given = (body ?? {}) as { consent?: unknown; consentText?: unknown };
  if (given.consent !== true)
    return "Please confirm the start of work before the withdrawal period ends.";
  return given.consentText === customConsentText
    ? null
    : "The consent text has changed. Reload the page and try again.";
}
