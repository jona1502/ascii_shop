// Deletes what the rules in cleanup-rules.ts call due, in small batches so that
// a large table does not hold up the shop. The client is passed in, so that the
// tests can record every call. No `@/` imports.
import type { Prisma, PrismaClient } from "@prisma/client";
import {
  cleanupRules,
  cleanupSettings,
  ruleWhere,
  type CleanupConfig,
  type CleanupSetting,
  type RuleId,
} from "./cleanup-rules.ts";

const BATCH_SIZE = 1000;
const PAUSE_MS = 100;
const REFUND_REJECTED = "order.refund_rejected";

type Where = Record<string, unknown>;
type Row = Record<string, unknown>;

type Table = {
  findMany(args: object): Promise<Row[]>;
  count(args: object): Promise<number>;
  deleteMany(args: object): Promise<{ count: number }>;
};

/** One rule, read and applied page by page. */
type Step = {
  /** The keys that are due after `cursor`, and where to go on, or null. */
  page(cursor: string | null): Promise<{ next: string | null; due: string[] }>;
  remove(keys: string[]): Promise<number>;
  /** All due rows at once, where the database can count them. */
  count?(): Promise<number>;
};

const table = (db: PrismaClient, model: string) =>
  (db as unknown as Record<string, Table>)[
    model[0].toLowerCase() + model.slice(1)
  ];

/**
 * What pages and deletions go by. A day of `CampaignPurchase` has several rows:
 * they are due together, and deleting the day takes all of them.
 */
const keyOf = (model: string) =>
  ({ RateLimit: "key", AnalyticsSalt: "day", CampaignPurchase: "day" })[
    model
  ] ?? "id";

/** A page of rows in the order of their key. */
async function pageOf(
  db: PrismaClient,
  model: string,
  where: Where,
  select: Where,
  cursor: string | null,
  take: number,
) {
  const key = keyOf(model);
  const rows = await table(db, model).findMany({
    where: cursor === null ? where : { AND: [where, { [key]: { gt: cursor } }] },
    select: { [key]: true, ...select },
    orderBy: { [key]: "asc" },
    take,
  });
  return {
    rows,
    keys: rows.map((row) => row[key] as string),
    next: rows.length < take ? null : (rows.at(-1)![key] as string),
  };
}

function deleteRows(
  db: PrismaClient,
  model: string,
  where: Where,
  take: number,
): Step {
  return {
    count: () => table(db, model).count({ where }),
    async page(cursor) {
      const { keys, next } = await pageOf(db, model, where, {}, cursor, take);
      return { next, due: keys };
    },
    async remove(keys) {
      // The condition again: a row may have changed since it was read.
      const { count } = await table(db, model).deleteMany({
        where: { AND: [where, { [keyOf(model)]: { in: keys } }] },
      });
      return count;
    },
  };
}

type Account = { id: string; email: string };

/** The accounts that no guest order, audit entry or recent mail points to. */
async function untraced(
  db: Prisma.TransactionClient,
  accounts: Account[],
  before: Date,
) {
  const ids = accounts.map((account) => account.id);
  const [guestOrders, audited, mailed] = await Promise.all([
    db.order.findMany({
      where: {
        email: {
          in: accounts.map((account) => account.email),
          mode: "insensitive",
        },
      },
      select: { email: true },
    }),
    db.auditLog.findMany({
      where: { targetType: "user", targetId: { in: ids } },
      select: { targetId: true },
    }),
    db.emailLog.findMany({
      where: { userId: { in: ids }, createdAt: { gte: before } },
      select: { userId: true },
    }),
  ]);
  const ordered = new Set(guestOrders.map((o) => o.email.toLowerCase()));
  const traced = new Set([
    ...audited.map((entry) => entry.targetId),
    ...mailed.map((mail) => mail.userId),
  ]);
  return accounts
    .filter((account) => !ordered.has(account.email.toLowerCase()))
    .map((account) => account.id)
    .filter((id) => !traced.has(id));
}

/** Accounts, minus those with a trace the condition cannot express. */
function deleteAccounts(db: PrismaClient, where: Where, take: number): Step {
  const before = (where.createdAt as { lt: Date }).lt;
  return {
    async page(cursor) {
      const { rows, keys, next } = await pageOf(
        db,
        "User",
        where,
        { email: true },
        cursor,
        take,
      );
      if (!keys.length) return { next, due: [] };
      const due = await untraced(db, rows as Account[], before);
      return { next, due };
    },
    remove(ids) {
      return db.$transaction(async (tx) => {
        const found = await tx.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, email: true },
        });
        // Again: a trace may have arrived since the page was read.
        const due = await untraced(tx, found, before);
        const { count } = await tx.user.deleteMany({
          where: { AND: [where, { id: { in: due } }] },
        });
        const left = await tx.user.findMany({
          where: { id: { in: ids } },
          select: { id: true },
        });
        const kept = new Set(left.map((user) => user.id));
        const gone = found.filter((user) => !kept.has(user.id));
        const goneIds = gone.map((user) => user.id);
        // Nobody could find these rows without the account.
        await tx.emailLog.deleteMany({
          where: { userId: { in: goneIds }, orderId: null },
        });
        await tx.verification.deleteMany({
          where: {
            OR: [
              { value: { in: goneIds } },
              {
                identifier: {
                  in: gone.flatMap(({ email }) => [
                    email,
                    `email-verification-otp-${email.toLowerCase()}`,
                  ]),
                },
              },
            ],
          },
        });
        return count;
      });
    },
  };
}

/** The entry without its ban reason, or undefined if it has none. */
function withoutReason(value: unknown) {
  if (!value || typeof value !== "object" || !("banReason" in value)) return;
  return value.banReason ? { ...value, banReason: null } : undefined;
}

/** The rows stay, only the free text of the reason goes. */
function redactBanReasons(
  db: PrismaClient,
  anonymizations: Where,
  take: number,
): Step {
  const select = { id: true, before: true, after: true } as const;
  return {
    async page(cursor) {
      const { rows, next } = await pageOf(
        db,
        "AuditLog",
        anonymizations,
        { targetId: true },
        cursor,
        take,
      );
      if (!rows.length) return { next, due: [] };
      const entries = await db.auditLog.findMany({
        where: {
          targetType: "user",
          targetId: { in: rows.map((row) => row.targetId as string) },
          action: { in: ["customer.ban", "customer.unban"] },
        },
        select,
      });
      const due = entries
        .filter((e) => withoutReason(e.before) || withoutReason(e.after))
        .map((e) => e.id);
      return { next, due };
    },
    async remove(ids) {
      const entries = await db.auditLog.findMany({
        where: { id: { in: ids } },
        select,
      });
      for (const entry of entries)
        await db.auditLog.update({
          where: { id: entry.id },
          data: {
            before: withoutReason(entry.before),
            after: withoutReason(entry.after),
          },
        });
      return entries.length;
    },
  };
}

/**
 * The number of rejected refunds is part of the idempotency key of the next
 * one, so those of an order stay together while one of them is kept.
 */
async function auditLogWhere(db: PrismaClient, where: Where): Promise<Where> {
  const { lt } = where.createdAt as { lt: Date };
  const recent = await db.auditLog.findMany({
    where: { action: REFUND_REJECTED, createdAt: { gte: lt } },
    select: { targetId: true },
  });
  if (!recent.length) return where;
  const targets = [...new Set(recent.map((entry) => entry.targetId!))];
  return {
    AND: [
      where,
      {
        NOT: {
          AND: [{ action: REFUND_REJECTED }, { targetId: { in: targets } }],
        },
      },
    ],
  };
}

async function stepFor(
  db: PrismaClient,
  id: RuleId,
  where: Where,
  take: number,
): Promise<Step> {
  if (id === "unconfirmedAccounts") return deleteAccounts(db, where, take);
  if (id === "banReasons") return redactBanReasons(db, where, take);
  return deleteRows(
    db,
    cleanupRules[id].model,
    id === "auditLog" ? await auditLogWhere(db, where) : where,
    take,
  );
}

type Options = {
  now: Date;
  config: CleanupConfig;
  env?: Record<string, string | undefined>;
  batchSize?: number;
};

const ruleIds = Object.keys(cleanupRules) as RuleId[];

/** Only a code or a class name: database messages can quote the data. */
export function errorCode(error: unknown) {
  if (!(error instanceof Error)) return "Unknown error";
  const { code } = error as { code?: unknown };
  return typeof code === "string" ? code : error.name;
}

export type CleanupResult = {
  /** Rows per rule that ran, deleted or, for ban reasons, changed. */
  deleted: Partial<Record<RuleId, number>>;
  failed: { rule: RuleId; error: string }[];
  /** True if `onBatch` asked to stop. */
  stopped: boolean;
};

/**
 * Applies every rule that is on. A rule that fails is reported and the others
 * still run. Running it twice does no harm.
 */
export async function runCleanup(
  db: PrismaClient,
  {
    now,
    config,
    env = {},
    batchSize = BATCH_SIZE,
    pauseMs = PAUSE_MS,
    onBatch,
  }: Options & {
    pauseMs?: number;
    /** Called after every batch; false ends the run. */
    onBatch?: () => boolean | Promise<boolean>;
  },
): Promise<CleanupResult> {
  const result: CleanupResult = { deleted: {}, failed: [], stopped: false };
  for (const id of ruleIds) {
    const where = ruleWhere(id, now, config, env);
    if (!where) continue;
    let count = 0;
    result.deleted[id] = 0;
    try {
      const step = await stepFor(db, id, where, batchSize);
      let cursor: string | null = null;
      do {
        const { next, due }: Awaited<ReturnType<Step["page"]>> =
          await step.page(cursor);
        cursor = next;
        if (due.length) count += await step.remove(due);
        result.deleted[id] = count;
        if ((due.length || next !== null) && onBatch && !(await onBatch()))
          return { ...result, stopped: true };
        if (next !== null && pauseMs)
          await new Promise((done) => setTimeout(done, pauseMs));
      } while (cursor !== null);
    } catch (error) {
      result.failed.push({ rule: id, error: errorCode(error) });
    }
  }
  return result;
}

export type PreviewRow = {
  id: RuleId;
  model: string;
  label: string;
  /** The environment variable of an optional rule. */
  setting: string | null;
  /** The limit in words and the rows due now, both null while off. */
  limit: string | null;
  rows: number | null;
};

async function countDue(step: Step) {
  if (step.count) return step.count();
  let rows = 0;
  let cursor: string | null = null;
  do {
    const { next, due }: Awaited<ReturnType<Step["page"]>> =
      await step.page(cursor);
    rows += due.length;
    cursor = next;
  } while (cursor !== null);
  return rows;
}

/** What a run at `now` would delete. Reads only. */
export async function previewCleanup(
  db: PrismaClient,
  { now, config, env = {}, batchSize = BATCH_SIZE }: Options,
): Promise<PreviewRow[]> {
  const preview: PreviewRow[] = [];
  for (const id of ruleIds) {
    const rule = cleanupRules[id];
    const setting: CleanupSetting | null =
      "setting" in rule ? rule.setting : null;
    const where = ruleWhere(id, now, config, env);
    const rows = where
      ? await countDue(await stepFor(db, id, where, batchSize))
      : null;
    preview.push({
      id,
      model: rule.model,
      label: rule.label,
      setting: setting && cleanupSettings[setting].name,
      limit: where ? rule.limit(setting ? config.days[setting]! : 0) : null,
      rows,
    });
  }
  return preview;
}
