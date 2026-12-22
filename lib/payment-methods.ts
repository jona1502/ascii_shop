/**
 * Which payment methods a checkout offers, from STRIPE_PAYMENT_METHODS. Cards
 * are always offered, so no value of the setting can lock out card customers.
 *
 * No imports, so the tests can load this file directly.
 */

/** Everything the shop may offer, in the order it is sent to Stripe. */
const supported = [
  "card",
  "paypal",
  "link",
  "sepa_debit",
  "klarna",
] as const;

type PaymentMethod = (typeof supported)[number];

type Env = Record<string, string | undefined>;

export function paymentMethods(env: Env) {
  const listed = (env.STRIPE_PAYMENT_METHODS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  const methods: PaymentMethod[] = supported.filter(
    (method) => method === "card" || listed.includes(method),
  );
  // Shown to the operator, so anything odd is not repeated.
  const ignored = [
    ...new Set(
      listed
        .filter((entry) => !(supported as readonly string[]).includes(entry))
        .map((entry) =>
          /^[a-z0-9_-]{1,32}$/.test(entry) ? entry : "(unreadable)",
        ),
    ),
  ];
  return { methods, ignored };
}

/**
 * The methods asked for that Stripe left out of the session. It drops those
 * that are not activated in the account, without an error.
 */
export function notOffered(
  methods: readonly string[],
  offered: readonly string[] | undefined,
) {
  return offered ? methods.filter((method) => !offered.includes(method)) : [];
}
