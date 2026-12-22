// Pure rules for the mails to the operator. No app imports, so the tests can
// load this file directly.

export type AlertKind =
  | "webhook"
  | "order-mail"
  | "backup"
  | "payment-methods";

const HOUR = 60 * 60 * 1000;

/** One mail per kind and window. A broken backup stays broken for hours. */
export const alertWindowMs: Record<AlertKind, number> = {
  webhook: HOUR,
  "order-mail": HOUR,
  backup: 24 * HOUR,
  "payment-methods": 24 * HOUR,
};

export function operatorAddress(env: Record<string, string | undefined>) {
  return env.OPERATOR_EMAIL?.trim() || env.ADMIN_EMAIL?.trim() || null;
}

export function backupNeedsAlert(level: string) {
  return level === "failed" || level === "stale" || level === "invalid";
}

/** Only ids and texts of our own: no customer data, no error messages. */
export type AlertDetail = {
  stripeEventId?: string;
  orderId?: string;
  backup?: string;
  methods?: string;
};

export type OperatorMail = { subject: string; lines: string[]; url?: string };

const adminUrl = (shopUrl: string | undefined, path: string) =>
  shopUrl ? new URL(path, shopUrl).toString() : undefined;

export function alertMail(
  kind: AlertKind,
  { stripeEventId, orderId, backup, methods }: AlertDetail,
  shopUrl: string | undefined,
): OperatorMail {
  const quiet = "Further failures of this kind are not mailed for an hour.";
  if (kind === "webhook")
    return {
      subject: "[ascii_shop] Stripe webhook failed",
      lines: [
        `The Stripe event ${stripeEventId} could not be processed. Stripe retries it.`,
        "See the event in the Stripe dashboard and the web container log.",
        quiet,
      ],
      url: adminUrl(shopUrl, "/admin/settings/health"),
    };
  if (kind === "order-mail")
    return {
      subject: "[ascii_shop] Order mail failed",
      lines: [
        `A mail for order ${orderId} could not be sent.`,
        'Check the order, or the order filter "Mail not sent" for others.',
        quiet,
      ],
      url: adminUrl(shopUrl, `/admin/orders/${orderId}`),
    };
  if (kind === "payment-methods")
    return {
      subject: "[ascii_shop] A payment method is not offered",
      lines: [
        `A checkout went out without: ${methods}. Cards keep working.`,
        "Activate the method in the Stripe dashboard, or remove it from STRIPE_PAYMENT_METHODS. The amount or currency can rule a method out, too.",
        "This is not mailed again for a day.",
      ],
      url: adminUrl(shopUrl, "/admin/settings/health"),
    };
  return {
    subject: "[ascii_shop] Database backup needs attention",
    lines: [backup ?? "The backup did not succeed."],
    url: adminUrl(shopUrl, "/admin/settings/health"),
  };
}

export function newOrderMail(
  orderId: string,
  shopUrl: string | undefined,
): OperatorMail {
  return {
    subject: "[ascii_shop] New order",
    lines: [`Order ${orderId} has been paid.`],
    url: adminUrl(shopUrl, `/admin/orders/${orderId}`),
  };
}
