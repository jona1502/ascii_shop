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

export function isSupportedMethod(value: string | undefined) {
  return (supported as readonly string[]).includes(value ?? "");
}

export type MethodAlert = {
  problem: "unknown" | "not-offered" | "refused";
  methods: string;
  reason?: string;
};

/**
 * What the operator learns about a refusal. Stripe's message can quote what was
 * sent, the customer's email address among it, so only the error code and the
 * request id are passed on. Stripe's log of that request has the message.
 */
export function refusalReason({
  code,
  requestId,
}: {
  code?: string;
  requestId?: string;
}) {
  const reason = /^[a-z0-9_]{1,64}$/.test(code ?? "")
    ? `Error code: ${code}.`
    : "Stripe gave no error code.";
  return /^req_[A-Za-z0-9]{1,64}$/.test(requestId ?? "")
    ? `${reason} The log of request ${requestId} in the Stripe dashboard has the message.`
    : reason;
}

/**
 * What went wrong at one checkout, one entry per mail to the operator. Methods
 * that Stripe left out are listed one by one, so that none hides another.
 */
export function methodAlerts({
  ignored,
  dropped,
  refused,
}: {
  ignored: readonly string[];
  dropped: readonly string[];
  refused?: { methods: readonly string[]; reason?: string };
}): MethodAlert[] {
  const alerts: MethodAlert[] = [];
  if (ignored.length)
    alerts.push({ problem: "unknown", methods: ignored.join(", ") });
  for (const method of dropped)
    alerts.push({ problem: "not-offered", methods: method });
  if (refused)
    alerts.push({
      problem: "refused",
      methods: refused.methods.join(", "),
      ...(refused.reason && { reason: refused.reason }),
    });
  return alerts;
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

/**
 * Label of the health line. It reads the setting only: whether Stripe offers a
 * method shows at a checkout and is mailed to the operator then.
 */
export const paymentMethodsLabel = "Configured payment methods";

/** Longer than any method here takes, bank debits included. */
const stuckAfterMs = 21 * 24 * 60 * 60 * 1000;

/**
 * Line of the admin health page. A payment that stays pending usually means
 * that the webhook does not receive the async_payment events.
 */
export function paymentMethodStatus(
  env: Env,
  pending: { count: number; oldest: Date | null },
  now = new Date(),
) {
  const { methods, ignored } = paymentMethods(env);
  const stuck =
    pending.oldest !== null &&
    now.getTime() - pending.oldest.getTime() > stuckAfterMs;
  const parts = [methods.join(", ")];
  if (ignored.length)
    parts.push(
      `Unknown in STRIPE_PAYMENT_METHODS and ignored: ${ignored.join(", ")}`,
    );
  if (methods.length > 1)
    parts.push("The webhook needs both checkout.session.async_payment events");
  if (pending.count)
    parts.push(
      `${pending.count} ${pending.count === 1 ? "payment" : "payments"} pending` +
        (stuck
          ? ", the oldest for over 21 days: check the webhook events in Stripe"
          : ""),
    );
  return {
    status: ignored.length || stuck ? ("error" as const) : ("ok" as const),
    detail: parts.join(" · "),
  };
}
