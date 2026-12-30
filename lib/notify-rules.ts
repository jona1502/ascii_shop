// Pure rules for the mails to the operator. Only imports of other pure files, so
// the tests can load this file directly.
import { orderReference } from "./account-library.ts";
import { discountText } from "./discount-rules.ts";
import { isSupportedMethod, type MethodAlert } from "./payment-methods.ts";
import { isTestSession } from "./stripe-mode.ts";

export type AlertKind =
  | "webhook"
  | "order-mail"
  | "backup"
  | "payment-methods"
  | "cleanup"
  | "withdrawal"
  | "withdrawal-mail"
  | "custom-message"
  | "custom-abandoned"
  | "custom-payment";

/** Why a paid custom order opened no job. */
export type CustomPaymentProblem = "gone" | "linked" | "amount";

const customProblems: Record<CustomPaymentProblem, string> = {
  gone: "Its request no longer exists, for example because the account was deleted.",
  linked: "Its request already belongs to another paid order: it was paid twice.",
  amount: "The amount paid does not match the price of its request.",
};

const HOUR = 60 * 60 * 1000;

/** One mail per kind and window. A broken backup stays broken for hours. */
export const alertWindowMs: Record<AlertKind, number> = {
  webhook: HOUR,
  "order-mail": HOUR,
  backup: 24 * HOUR,
  "payment-methods": 24 * HOUR,
  cleanup: 24 * HOUR,
  // One per hour: per named order, and one for all without an order.
  withdrawal: HOUR,
  "withdrawal-mail": HOUR,
  // Sent only once the operator had read everything, so a short window.
  "custom-message": 5 * 60 * 1000,
  // One per order, see alertKey.
  "custom-payment": HOUR,
  "custom-abandoned": HOUR,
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
  problem?: MethodAlert["problem"];
  reason?: string;
  cleanup?: string;
  withdrawalId?: string;
  customOrderId?: string;
  /** When the operator last read that chat, 0 for never. */
  shopReadAt?: number;
  custom?: CustomPaymentProblem;
};

/**
 * The rate limit slot of an alert, one mail each per window. A typo in the
 * setting must not hide a refused method. The number of slots is fixed.
 */
export function alertKey(
  kind: AlertKind,
  { problem, methods, orderId, customOrderId, shopReadAt }: AlertDetail,
) {
  const key = `notify:${kind}`;
  // One per read of the chat, so the window cannot swallow the next batch.
  if (kind === "custom-message")
    return `${key}:${customOrderId}:${shopReadAt ?? 0}`;
  const perOrder =
    kind === "withdrawal" ||
    kind === "custom-payment" ||
    kind === "custom-abandoned";
  if (perOrder && orderId) return `${key}:${orderId}`;
  // A payment whose order has not arrived yet.
  if (kind === "custom-abandoned") return `${key}:${customOrderId}`;
  if (kind !== "payment-methods" || !problem) return key;
  return problem === "not-offered" && isSupportedMethod(methods)
    ? `${key}:${problem}:${methods}`
    : `${key}:${problem}`;
}

export type OperatorMail = { subject: string; lines: string[]; url?: string };

const adminUrl = (shopUrl: string | undefined, path: string) =>
  shopUrl ? new URL(path, shopUrl).toString() : undefined;

function paymentMethodLines({ methods, problem, reason }: AlertDetail) {
  if (problem === "unknown")
    return [
      `STRIPE_PAYMENT_METHODS has entries the shop does not know: ${methods}. They are ignored, cards keep working.`,
      "Correct or remove them.",
    ];
  if (problem === "refused")
    return [
      `Stripe refused a checkout with: ${methods}. It went out with cards only.`,
      ...(reason ? [reason] : []),
      "Check these methods in the Stripe dashboard, or remove them from STRIPE_PAYMENT_METHODS.",
    ];
  return [
    `A checkout went out without: ${methods}. Cards keep working.`,
    "Activate the method in the Stripe dashboard, or remove it from STRIPE_PAYMENT_METHODS. The amount or currency can rule a method out, too.",
  ];
}

export function alertMail(
  kind: AlertKind,
  {
    stripeEventId,
    orderId,
    backup,
    methods,
    problem,
    reason,
    cleanup,
    withdrawalId,
    customOrderId,
    custom,
  }: AlertDetail,
  shopUrl: string | undefined,
): OperatorMail {
  const quiet = "Further failures of this kind are not mailed for an hour.";
  if (kind === "custom-message")
    return {
      subject: "[ascii_shop] New message on a custom order",
      lines: [
        "A customer wrote about a custom wallpaper.",
        "No further mail for this order until the chat was read.",
      ],
      url: adminUrl(shopUrl, `/admin/custom/${customOrderId}`),
    };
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
  if (kind === "withdrawal")
    return {
      subject: "[ascii_shop] Withdrawal declaration received",
      lines: [
        orderId
          ? `A withdrawal declaration ${withdrawalId} names order ${orderId}.`
          : `A withdrawal declaration ${withdrawalId} matches no order. Further ones of this kind are not mailed for an hour.`,
        "Nothing is refunded automatically.",
      ],
      url: adminUrl(shopUrl, "/admin/withdrawals"),
    };
  if (kind === "withdrawal-mail")
    return {
      subject: "[ascii_shop] Withdrawal confirmation not sent",
      lines: [
        `The confirmation of receipt for declaration ${withdrawalId} was not sent.`,
        "Send it from the list of withdrawals. Further cases are not mailed for an hour.",
      ],
      url: adminUrl(shopUrl, "/admin/withdrawals"),
    };
  if (kind === "payment-methods")
    return {
      subject: "[ascii_shop] A payment method is not offered",
      lines: [
        ...paymentMethodLines({ methods, problem, reason }),
        "The same problem is not mailed again for a day.",
      ],
      url: adminUrl(shopUrl, "/admin/settings/health"),
    };
  if (kind === "custom-payment")
    return {
      subject: "[ascii_shop] Custom order payment needs a look",
      lines: [
        `Order ${orderId} paid for a custom wallpaper, but no job was opened.`,
        custom ? customProblems[custom] : "",
        "The money is recorded. Refund the order or contact the customer.",
      ].filter(Boolean),
      url: adminUrl(shopUrl, `/admin/orders/${orderId}`),
    };
  if (kind === "custom-abandoned" && !orderId)
    return {
      subject: "[ascii_shop] Custom order lost its account",
      lines: [
        `The account of custom order request ${customOrderId} was anonymized while its payment was on the way.`,
        "Refund the payment in Stripe, or the order once it shows up.",
      ],
      url: adminUrl(shopUrl, "/admin/orders"),
    };
  if (kind === "custom-abandoned")
    return {
      subject: "[ascii_shop] Custom order lost its account",
      lines: [
        `The account of order ${orderId} was anonymized before its custom wallpaper was delivered.`,
        "Refund the order.",
      ],
      url: adminUrl(shopUrl, `/admin/orders/${orderId}`),
    };
  if (kind === "cleanup")
    return {
      subject: "[ascii_shop] Data cleanup needs attention",
      lines: [cleanup ?? "The cleanup did not succeed."],
      url: adminUrl(shopUrl, "/admin/settings/health"),
    };
  return {
    subject: "[ascii_shop] Database backup needs attention",
    lines: [backup ?? "The backup did not succeed."],
    url: adminUrl(shopUrl, "/admin/settings/health"),
  };
}

/** What the mail about a sale needs of the order. No customer data. */
export type SoldOrder = {
  id: string;
  stripeSessionId: string;
  createdAt: Date;
  currency: string;
  total: number;
  discount: number | null;
  codeDiscount: number | null;
  discountCode: string | null;
  discountPercent: number | null;
  items: {
    scene: string;
    name: string | null;
    package: string;
    price: number;
  }[];
};

/** The texts of the mail, ready to be shown. */
export type Sale = {
  title: string;
  items: { name: string; pack: string; amount: string }[];
  discount: { label: string; amount: string } | null;
  total: string;
  time: string;
  reference: string;
  test: boolean;
};

export type SaleMail = {
  subject: string;
  preview: string;
  sale: Sale;
  url?: string;
};

const packNames: Record<string, string> = { komplett: "Wallpaper pack" };

const saleTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

/** On one line, so that a name cannot add to the headers of a mail. */
const oneLine = (value: string) => value.replace(/[\s\p{Cc}]+/gu, " ").trim();

export function newOrderMail(
  order: SoldOrder,
  shopUrl: string | undefined,
): SaleMail {
  const money = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: order.currency.toUpperCase(),
  });
  const amount = (cents: number) => money.format(cents / 100);
  const items = order.items.map((item) => ({
    name: oneLine(item.name ?? item.scene),
    pack: packNames[item.package] ?? item.package,
    amount: amount(item.price),
  }));
  const [first, ...more] = items;
  const test = isTestSession(order.stripeSessionId);
  const kind = test ? "New test order" : "New order";
  const paid = order.total ? amount(order.total) : "Free";
  const reference = `#${orderReference(order.id)}`;
  const time = `${saleTime.format(order.createdAt)} (Berlin time)`;
  const discount = discountText(order);
  const scenes = more.length ? `${first.name} +${more.length} more` : first.name;
  // What the subject does not say yet.
  const preview = [
    more.length ? items.map((item) => item.name).join(", ") : first.pack,
    ...(order.discountCode ? [`code ${order.discountCode}`] : []),
    reference,
    ...(more.length || order.discountCode ? [] : [time]),
  ].join(" · ");
  return {
    subject: `${kind}: ${paid} · ${scenes}`,
    preview,
    sale: {
      title: `${kind}: ${paid}`,
      items,
      discount: discount
        ? { label: discount, amount: amount(order.discount!) }
        : null,
      total: amount(order.total),
      time,
      reference,
      test,
    },
    url: adminUrl(shopUrl, `/admin/orders/${order.id}`),
  };
}
