// Pure rules of the daily cleanup: what is deleted when, and why every table is
// treated the way it is. No `@/` imports, so the tests load this file directly.
import { eventCutoff, eventRetentionDays } from "./download-rules.ts";
import {
  berlinDay,
  retentionCutoff,
  RETENTION_MONTHS,
} from "./page-view-rules.ts";

/**
 * How long an expired download link is kept: as long as the download records,
 * which refer to it. Until then the admin sees it, and a customer who opens it
 * is told that it has expired.
 */
export const linkRetentionDays = eventRetentionDays;

/**
 * The rows prevent double processing. Stripe retries for up to 3 days, an event
 * can be sent again by hand for up to 30 days (dashboard 15, CLI 30), and the
 * health page shows refused ones for 7.
 */
export const minStripeEventDays = 30;

/** A custom order that was never paid is technically worthless after this. */
export const customDraftDays = 30;

const maxDays = 36_500;

/**
 * The rules that stay off until the owner sets a period. There is no default on
 * purpose: these periods are a legal decision.
 */
export const cleanupSettings = {
  unconfirmedAccounts: { name: "CLEANUP_UNCONFIRMED_ACCOUNT_DAYS", min: 1 },
  mailLog: { name: "CLEANUP_MAIL_LOG_DAYS", min: 1 },
  stripeEvents: { name: "CLEANUP_STRIPE_EVENT_DAYS", min: minStripeEventDays },
  auditLog: { name: "CLEANUP_AUDIT_LOG_DAYS", min: 1 },
  banReasons: { name: "CLEANUP_BAN_REASON_DAYS", min: 1 },
} as const;

export type CleanupSetting = keyof typeof cleanupSettings;

export type CleanupConfig = {
  /** Null: the rule is off. */
  days: Record<CleanupSetting, number | null>;
  /** Settings that were not applied. Safe to log and to show to the admin. */
  problems: string[];
};

type Env = Record<string, string | undefined>;

export function cleanupConfig(env: Env): CleanupConfig {
  const days = {} as CleanupConfig["days"];
  const problems: string[] = [];
  for (const [setting, { name, min }] of Object.entries(cleanupSettings)) {
    const value = env[name];
    days[setting as CleanupSetting] = null;
    if (!value) continue;
    const number = /^[1-9]\d{0,4}$/.test(value) ? Number(value) : NaN;
    if (number >= min && number <= maxDays)
      days[setting as CleanupSetting] = number;
    else
      problems.push(
        `${name} must be a whole number of days, at least ${min} and at most ${maxDays}. Nothing is deleted for it.`,
      );
  }
  // Both logs hold what protects an account from the account rule. Kept
  // shorter than it, they would lose that trace first and the account after.
  const accounts = days.unconfirmedAccounts;
  for (const log of ["mailLog", "auditLog"] as const) {
    const kept = days[log];
    if (accounts === null || kept === null || kept >= accounts) continue;
    days.unconfirmedAccounts = null;
    problems.push(
      `${cleanupSettings.unconfirmedAccounts.name} is not applied while ${cleanupSettings[log].name} is shorter than it. No account is deleted.`,
    );
  }
  const known: string[] = Object.values(cleanupSettings).map((s) => s.name);
  for (const name of Object.keys(env))
    if (name.startsWith("CLEANUP_") && !known.includes(name))
      problems.push(`${name} is not a known setting.`);
  return { days, problems };
}

/**
 * The environment of a preview: periods from its address replace the set ones,
 * so that the owner can try one out before setting it.
 */
export function previewEnv(
  env: Env,
  query: Record<string, string | string[] | undefined>,
): Env {
  const tried = Object.values(cleanupSettings).flatMap(({ name }) => {
    const value = query[name];
    return typeof value === "string" && value ? [[name, value]] : [];
  });
  return { ...env, ...Object.fromEntries(tried) };
}

const daysBefore = (now: Date, days: number) =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

type Rule = {
  /** The Prisma model the rule deletes or changes rows of. */
  model: string;
  label: string;
  /** Set for the rules that are off by default. */
  setting?: CleanupSetting;
  /** The limit in words, for the preview. */
  limit: (days: number) => string;
  /** The Prisma condition of the rows that are due. */
  where: (now: Date, days: number, env: Env) => Record<string, unknown>;
};

const count = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;
const olderThan = (days: number) => `older than ${count(days)}`;

/** In the order in which they run. */
export const cleanupRules = {
  sessions: {
    model: "Session",
    label: "Expired sessions",
    limit: () => "after expiry",
    where: (now) => ({ expiresAt: { lt: now } }),
  },
  verifications: {
    model: "Verification",
    label: "Expired verification tokens",
    limit: () => "after expiry",
    where: (now) => ({ expiresAt: { lt: now } }),
  },
  rateLimits: {
    model: "RateLimit",
    label: "Expired rate limit counters",
    limit: () => "after expiry",
    where: (now) => ({ expiresAt: { lte: now } }),
  },
  downloadLinks: {
    model: "DownloadLink",
    label: "Expired download links",
    limit: () => `${linkRetentionDays} days after expiry`,
    where: (now) => ({
      expiresAt: { lt: daysBefore(now, linkRetentionDays) },
    }),
  },
  downloadEvents: {
    model: "DownloadEvent",
    label: "Download records",
    limit: () => olderThan(eventRetentionDays),
    where: (now) => ({ createdAt: { lt: eventCutoff(now) } }),
  },
  pageViews: {
    model: "PageView",
    label: "Page views",
    limit: () => `older than ${RETENTION_MONTHS} months`,
    where: (now) => ({ createdAt: { lt: retentionCutoff(now) } }),
  },
  campaignPurchases: {
    model: "CampaignPurchase",
    label: "Purchases per campaign",
    limit: () => `older than ${RETENTION_MONTHS} months`,
    where: (now) => ({ day: { lt: berlinDay(retentionCutoff(now)) } }),
  },
  salts: {
    model: "AnalyticsSalt",
    label: "Old visitor hash keys",
    limit: () => "before today",
    where: (now) => ({ day: { lt: berlinDay(now) } }),
  },
  // Before the accounts: a removed draft no longer holds its account. The age
  // counts from the last change, so a checkout just started is safe.
  customDrafts: {
    model: "CustomOrder",
    label: "Unpaid custom order drafts",
    limit: () => `untouched for ${customDraftDays} days`,
    where: (now) => ({
      status: "DRAFT",
      orderId: null,
      updatedAt: { lt: daysBefore(now, customDraftDays) },
    }),
  },
  // Before the mail log, whose recent entries protect an account.
  unconfirmedAccounts: {
    model: "User",
    label: "Accounts never confirmed",
    setting: "unconfirmedAccounts",
    limit: (days) => `${olderThan(days)}, without any trace`,
    where: (now, days, env) => {
      const admin = env.ADMIN_EMAIL?.trim().toLowerCase();
      return {
        emailVerified: false,
        // A ban, also the one of an anonymized account, must outlive this.
        banned: false,
        role: { not: "admin" },
        ...(admin && { email: { not: admin } }),
        createdAt: { lt: daysBefore(now, days) },
        orders: { none: {} },
        customOrders: { none: {} },
        sessions: { none: { expiresAt: { gte: now } } },
        OR: [
          { cart: { is: null } },
          { cart: { is: { items: { none: {} } } } },
        ],
      };
    },
  },
  mailLog: {
    model: "EmailLog",
    label: "Mail log",
    setting: "mailLog",
    limit: olderThan,
    where: (now, days) => ({ createdAt: { lt: daysBefore(now, days) } }),
  },
  stripeEvents: {
    model: "StripeEvent",
    label: "Processed Stripe events",
    setting: "stripeEvents",
    limit: olderThan,
    // Unprocessed and refused events have no `processedAt` and stay.
    where: (now, days) => ({ processedAt: { lt: daysBefore(now, days) } }),
  },
  // Before the audit log, which holds the record of the anonymization.
  banReasons: {
    model: "AuditLog",
    label: "Ban reasons of anonymized customers",
    setting: "banReasons",
    limit: (days) => `anonymized more than ${count(days)} ago`,
    // The records of the anonymizations that are old enough.
    where: (now, days) => ({
      action: "customer.anonymize",
      targetType: "user",
      createdAt: { lt: daysBefore(now, days) },
    }),
  },
  auditLog: {
    model: "AuditLog",
    label: "Audit log",
    setting: "auditLog",
    limit: olderThan,
    where: (now, days) => ({ createdAt: { lt: daysBefore(now, days) } }),
  },
} satisfies Record<string, Rule>;

export type RuleId = keyof typeof cleanupRules;

/** The condition of a rule, or null while it is off. */
export function ruleWhere(
  id: RuleId,
  now: Date,
  config: CleanupConfig,
  env: Env = {},
): Record<string, unknown> | null {
  const rule: Rule = cleanupRules[id];
  if (!rule.setting) return rule.where(now, 0, env);
  const days = config.days[rule.setting];
  return days === null ? null : rule.where(now, days, env);
}

/**
 * Every model of prisma/schema.prisma, so that a new table cannot be forgotten.
 * "default": deleted by the daily run. "optional": only with a period set.
 * "cascade": goes with its parent row. "kept": never touched by the run.
 * "files": goes once its stored file is deleted, a step of the daily run
 * outside these rules (`sweepFiles`).
 */
export const modelRetention: Record<
  string,
  {
    handling: "default" | "optional" | "cascade" | "kept" | "files";
    reason: string;
  }
> = {
  User: {
    handling: "optional",
    reason: "Only accounts never confirmed and without any trace.",
  },
  Session: { handling: "default", reason: "An expired session is worthless." },
  Account: {
    handling: "cascade",
    reason: "Password hash of an account, goes with the account.",
  },
  Verification: {
    handling: "default",
    reason: "An expired token cannot be used any more.",
  },
  Cart: { handling: "cascade", reason: "Goes with the account." },
  CartItem: { handling: "cascade", reason: "Goes with the cart." },
  Order: { handling: "kept", reason: "Needed for bookkeeping and tax." },
  OrderItem: { handling: "kept", reason: "Part of the order." },
  DownloadLink: {
    handling: "default",
    reason: "Worthless once expired, kept as long as the download records.",
  },
  RateLimit: {
    handling: "default",
    reason: "An expired counter has no effect.",
  },
  AuditLog: {
    handling: "optional",
    reason: "Record of admin actions, its period is a legal decision.",
  },
  EmailLog: {
    handling: "optional",
    reason: "Proof that mails were sent, its period is a legal decision.",
  },
  DownloadEvent: {
    handling: "default",
    reason: "Proof of delivery for disputes, period as published.",
  },
  StripeEvent: {
    handling: "optional",
    reason: "Prevents double processing of payments.",
  },
  Withdrawal: {
    handling: "kept",
    reason: "Legal declaration of a customer, its period is a legal decision.",
  },
  CustomOrder: {
    handling: "default",
    reason: "Only unpaid drafts, paid ones are kept with their order.",
  },
  CustomMessage: {
    handling: "cascade",
    reason: "Chat of a custom order, goes with it.",
  },
  CustomAttachment: {
    handling: "cascade",
    reason: "File entry of a chat message, goes with it.",
  },
  PendingFile: {
    handling: "files",
    reason: "Names a stored file without attachment, goes once it is deleted.",
  },
  Category: { handling: "kept", reason: "Catalog, no personal data." },
  Product: { handling: "kept", reason: "Catalog, no personal data." },
  ProductFile: { handling: "kept", reason: "Catalog, no personal data." },
  Setting: { handling: "kept", reason: "Shop settings and job status." },
  PageView: {
    handling: "default",
    reason: "Statistics, period as published.",
  },
  CampaignPurchase: {
    handling: "default",
    reason: "Statistics, kept as long as the page views.",
  },
  AnalyticsSalt: {
    handling: "default",
    reason: "Without an old key past visitor hashes cannot be recomputed.",
  },
};
