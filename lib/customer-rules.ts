// Pure rules for the admin customer management: anonymized values, guards,
// input parsing and the GDPR export shape. No `@/` imports, so the tests load
// this file directly.
import type { OrderStatus } from "@prisma/client";
import { isVoidTestOrder, type StripeEnv } from "./stripe-mode.ts";

export const anonymizedDomain = "anonymized.invalid";

export function anonymizedEmail(userId: string) {
  return `deleted-${userId}@${anonymizedDomain}`;
}

/**
 * True only for the exact address anonymizing wrote for this user. Any other
 * address on the reserved domain is not treated as anonymized.
 */
export function isAnonymizedEmail(email: string, userId: string) {
  return email.toLowerCase() === anonymizedEmail(userId).toLowerCase();
}

/**
 * An address anonymizing wrote, whoever it was for. Nothing can be delivered to
 * this domain.
 */
export function isRemovedAddress(email: string) {
  return email.toLowerCase().endsWith(`@${anonymizedDomain}`);
}

const comparable = (text: string) =>
  text.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Of the declarations on a customer's orders, the addresses that are the
 * customer's: one they ordered with, or one signed with the name of the
 * account. Anyone who knows an order number can name it, so the order alone
 * says nothing about who wrote.
 */
export function ownDeclarationAddresses(
  declarations: { name: string; email: string }[],
  customer: { name: string | null; emails: string[] },
) {
  const name = comparable(customer.name ?? "");
  const known = new Set(customer.emails.map((email) => email.toLowerCase()));
  return declarations
    .filter(
      (declaration) =>
        known.has(declaration.email.toLowerCase()) ||
        (name !== "" && comparable(declaration.name) === name),
    )
    .map((declaration) => declaration.email);
}

/** What an anonymized user row looks like. Banned so it can never sign in. */
export function anonymizedUserData(userId: string) {
  return {
    email: anonymizedEmail(userId),
    name: "",
    image: null,
    emailVerified: false,
    banned: true,
    banReason: "Anonymized",
    banExpires: null,
  };
}

type Target = { id: string; role?: string | null; email?: string };

export type CustomerAction =
  | "ban"
  | "anonymize"
  | "unban"
  | "verify"
  | "reset"
  | "revoke"
  | "export";

/** Actions that make no sense on an anonymized account. */
const finalAccountBlocks: readonly CustomerAction[] = ["ban", "unban", "verify", "reset"];

/**
 * Returns why the admin may not run the action on the target, or null.
 * Ban and anonymize are refused for oneself and for admins. An anonymized
 * account is final: it is already banned for good and cannot be anonymized
 * again, banned again, unbanned, verified or sent a reset mail. Revoking
 * sessions and exporting stay allowed.
 */
export function guardTarget(
  adminId: string,
  target: Target,
  action: CustomerAction,
): string | null {
  if (action === "ban" || action === "anonymize") {
    if (target.id === adminId) return `You cannot ${action} yourself.`;
    if (target.role === "admin")
      return `You cannot ${action} an admin account.`;
  }
  if (target.email && isAnonymizedEmail(target.email, target.id)) {
    if (action === "anonymize") return "This account is already anonymized.";
    if (finalAccountBlocks.includes(action)) return "This account is anonymized.";
  }
  return null;
}

const customerPath = /^\/api\/admin\/customers\/([A-Za-z0-9_-]{1,64})(?:\/|$)/;

/** The customer id in /api/admin/customers/<id>/..., or null if malformed. */
export function customerIdFromPath(pathname: string) {
  return customerPath.exec(pathname)?.[1] ?? null;
}

export const maxBanReasonLength = 500;

export function parseBanReason(
  value: unknown,
): { ok: true; value: string | null } | { ok: false } {
  if (value === undefined || value === null) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false };
  const text = value.trim();
  if (text.length > maxBanReasonLength) return { ok: false };
  return { ok: true, value: text || null };
}

export const pageSize = 25;
const maxSearchLength = 100;

export function parsePage(value: string | string[] | undefined) {
  const text = Array.isArray(value) ? value[0] : value;
  if (!text || !/^\d{1,9}$/.test(text)) return 1;
  return Math.max(1, Number(text));
}

export function parseSearch(value: string | string[] | undefined) {
  const text = Array.isArray(value) ? value[0] : value;
  return (text ?? "").trim().slice(0, maxSearchLength).trim();
}

export function pageCount(total: number) {
  return Math.max(1, Math.ceil(total / pageSize));
}

/**
 * Orders whose money counts as spent: every paid one, as in the reports.
 * Refunds are subtracted in netSpent, so a fully refunded order adds nothing.
 */
export const spentStatuses = [
  "PAID",
  "PARTIALLY_REFUNDED",
  "REFUNDED",
  "DISPUTED",
] as const satisfies readonly OrderStatus[];

export function netSpent(
  total: number | null | undefined,
  refunded: number | null | undefined,
) {
  return Math.max(0, (total ?? 0) - (refunded ?? 0));
}

type FigureOrder = {
  userId: string | null;
  status: OrderStatus;
  stripeSessionId: string;
  total: number;
  refundedAmount: number;
  createdAt: Date;
};

/**
 * Key figures of one customer, counted like the customer list: orders of the
 * account only (no guest orders with the same address), paid ones, and no test
 * orders while the key is live. `uncounted` says how many of the given orders
 * are left out.
 */
export function customerFigures(
  userId: string,
  orders: FigureOrder[],
  env: StripeEnv,
) {
  const counted = orders.filter(
    (order) =>
      order.userId === userId &&
      (spentStatuses as readonly OrderStatus[]).includes(order.status) &&
      !isVoidTestOrder(order.stripeSessionId, env),
  );
  const sum = (amount: (order: FigureOrder) => number) =>
    counted.reduce((total, order) => total + amount(order), 0);
  return {
    orders: counted.length,
    spent: netSpent(
      sum((order) => order.total),
      sum((order) => order.refundedAmount),
    ),
    lastOrder: counted.reduce<Date | null>(
      (last, order) =>
        last && last > order.createdAt ? last : order.createdAt,
      null,
    ),
    uncounted: orders.length - counted.length,
  };
}

const iso = (date: Date) => date.toISOString();

export type CustomerExportInput = {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    role: string;
    image: string | null;
    banned: boolean | null;
    banReason: string | null;
    banExpires: Date | null;
    createdAt: Date;
    updatedAt: Date;
  };
  accounts: { providerId: string; createdAt: Date }[];
  sessions: {
    ipAddress: string | null;
    userAgent: string | null;
    impersonatedBy: string | null;
    createdAt: Date;
    expiresAt: Date;
  }[];
  orders: {
    id: string;
    email: string;
    status: string;
    paymentFailedAt?: Date | null;
    total: number;
    subtotal: number | null;
    tax: number | null;
    country: string | null;
    currency: string;
    refundedAmount: number;
    discount?: number | null;
    discountCode?: string | null;
    stripeSessionId: string;
    paymentIntentId: string | null;
    note: string | null;
    consentAt: Date;
    consentText: string | null;
    createdAt: Date;
    items: {
      scene: string;
      package: string;
      name: string | null;
      price: number;
      listPrice?: number | null;
      links: { file: string; createdAt: Date; expiresAt: Date }[];
    }[];
  }[];
  emails: { kind: string; status: string; createdAt: Date }[];
  downloads: {
    orderId: string;
    file: string;
    result: string;
    ipHash: string | null;
    createdAt: Date;
  }[];
  withdrawals?: {
    createdAt: Date;
    name: string;
    email: string;
    orderNumber: string;
    items: string;
    confirmationSentAt: Date | null;
    handledAt: Date | null;
  }[];
  customOrders?: {
    id: string;
    createdAt: Date;
    motif: string;
    description: string;
    screen: string;
    priceCents: number;
    status: string;
    orderId: string | null;
    stripeSessionId: string | null;
    approvedAt: Date | null;
    deliveredAt: Date | null;
    messages: {
      author: string;
      body: string;
      createdAt: Date;
      attachments: { name: string; contentType: string; size: number }[];
    }[];
  }[];
};

/**
 * Shapes the data of one customer for a GDPR access request. Every field is
 * picked explicitly, so password hashes, OAuth tokens, session tokens and
 * internal error texts can never end up in the file.
 */
export function shapeCustomerExport(input: CustomerExportInput, now: Date) {
  const { user } = input;
  return {
    exportedAt: iso(now),
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      role: user.role,
      image: user.image,
      banned: Boolean(user.banned),
      banReason: user.banReason,
      banExpires: user.banExpires ? iso(user.banExpires) : null,
      createdAt: iso(user.createdAt),
      updatedAt: iso(user.updatedAt),
    },
    accounts: input.accounts.map((account) => ({
      provider: account.providerId,
      createdAt: iso(account.createdAt),
    })),
    sessions: input.sessions.map((session) => ({
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      impersonated: Boolean(session.impersonatedBy),
      createdAt: iso(session.createdAt),
      expiresAt: iso(session.expiresAt),
    })),
    orders: input.orders.map((order) => ({
      id: order.id,
      email: order.email,
      status: order.status,
      ...(order.paymentFailedAt && {
        paymentFailedAt: iso(order.paymentFailedAt),
      }),
      total: order.total,
      subtotal: order.subtotal,
      tax: order.tax,
      country: order.country,
      currency: order.currency,
      refundedAmount: order.refundedAmount,
      ...(order.discount && {
        discount: order.discount,
        discountCode: order.discountCode ?? null,
      }),
      stripeSessionId: order.stripeSessionId,
      paymentIntentId: order.paymentIntentId,
      note: order.note,
      consentAt: iso(order.consentAt),
      consentText: order.consentText,
      createdAt: iso(order.createdAt),
      items: order.items.map((item) => ({
        scene: item.scene,
        package: item.package,
        name: item.name,
        price: item.price,
        ...(item.listPrice && { listPrice: item.listPrice }),
        downloadLinks: item.links.map((link) => ({
          file: link.file,
          createdAt: iso(link.createdAt),
          expiresAt: iso(link.expiresAt),
        })),
      })),
    })),
    emails: input.emails.map((mail) => ({
      kind: mail.kind,
      status: mail.status,
      createdAt: iso(mail.createdAt),
    })),
    withdrawals: (input.withdrawals ?? []).map((withdrawal) => ({
      createdAt: iso(withdrawal.createdAt),
      name: withdrawal.name,
      email: withdrawal.email,
      orderNumber: withdrawal.orderNumber,
      items: withdrawal.items,
      confirmationSentAt: withdrawal.confirmationSentAt
        ? iso(withdrawal.confirmationSentAt)
        : null,
      handledAt: withdrawal.handledAt ? iso(withdrawal.handledAt) : null,
    })),
    customOrders: (input.customOrders ?? []).map((order) => ({
      id: order.id,
      createdAt: iso(order.createdAt),
      motif: order.motif,
      description: order.description,
      screen: order.screen,
      priceCents: order.priceCents,
      status: order.status,
      orderId: order.orderId,
      stripeSessionId: order.stripeSessionId,
      approvedAt: order.approvedAt ? iso(order.approvedAt) : null,
      deliveredAt: order.deliveredAt ? iso(order.deliveredAt) : null,
      messages: order.messages.map((message) => ({
        author: message.author,
        body: message.body,
        createdAt: iso(message.createdAt),
        attachments: message.attachments.map((file) => ({
          name: file.name,
          contentType: file.contentType,
          size: file.size,
        })),
      })),
    })),
    downloads: input.downloads.map((event) => ({
      orderId: event.orderId,
      file: event.file,
      result: event.result,
      ipHash: event.ipHash,
      createdAt: iso(event.createdAt),
    })),
  };
}
