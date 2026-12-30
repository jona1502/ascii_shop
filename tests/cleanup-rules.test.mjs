import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const load = () => import("../lib/cleanup-rules.ts");

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-12-22T12:00:00.000Z");
const ago = (days, ms = 0) => new Date(now.getTime() - days * DAY + ms);

const operators = {
  lt: (value, bound) => value < bound,
  lte: (value, bound) => value <= bound,
};

/** Evaluates the date (or day) limit of a rule's condition against one value. */
function matches(where, field, value) {
  return Object.entries(where[field]).every(([operator, bound]) =>
    operators[operator](value, bound),
  );
}

/** True for a value one moment before, exactly at and one moment after. */
function around(where, field, limit) {
  const at = (ms) => matches(where, field, new Date(limit.getTime() + ms));
  return [at(-1), at(0), at(1)];
}

/** Older than the limit goes, the limit itself stays. */
const olderThan = [true, false, false];

const off = {};
const all = {
  CLEANUP_UNCONFIRMED_ACCOUNT_DAYS: "30",
  CLEANUP_MAIL_LOG_DAYS: "90",
  CLEANUP_STRIPE_EVENT_DAYS: "60",
  CLEANUP_AUDIT_LOG_DAYS: "365",
  CLEANUP_BAN_REASON_DAYS: "7",
};

async function where(rule, env = all) {
  const { cleanupConfig, ruleWhere } = await load();
  return ruleWhere(rule, now, cleanupConfig(env), env);
}

test("an expired session or token is deleted, one that ends right now is not", async () => {
  for (const rule of ["sessions", "verifications"])
    assert.deepEqual(around(await where(rule, off), "expiresAt", now), olderThan, rule);
});

test("a rate limit counts as expired from the moment its code resets it", async () => {
  assert.deepEqual(around(await where("rateLimits", off), "expiresAt", now), [true, true, false]);
});

test("download links stay after expiry as long as the download records", async () => {
  const { linkRetentionDays } = await load();
  const { eventRetentionDays } = await import("../lib/download-rules.ts");
  assert.equal(linkRetentionDays, eventRetentionDays);
  assert.deepEqual(
    around(await where("downloadLinks", off), "expiresAt", ago(180)),
    olderThan,
  );
});

test("download records and page views keep the periods they have today", async () => {
  assert.deepEqual(around(await where("downloadEvents", off), "createdAt", ago(180)), olderThan);
  const { retentionCutoff } = await import("../lib/page-view-rules.ts");
  assert.deepEqual(around(await where("pageViews", off), "createdAt", retentionCutoff(now)), olderThan);
});

test("campaign purchases are kept as long as the page views", async () => {
  const { cleanupConfig, ruleWhere } = await load();
  // 25 months before, on the calendar of Berlin.
  const condition = ruleWhere("campaignPurchases", new Date("2026-12-22T12:00:00.000Z"), cleanupConfig(off), off);
  assert.equal(matches(condition, "day", "2024-11-21"), true);
  assert.equal(matches(condition, "day", "2024-11-22"), false);
});

test("the salt of today stays, older days go", async () => {
  const { cleanupConfig, ruleWhere } = await load();
  // 23:30 UTC is already the next day in Berlin.
  const lateEvening = new Date("2026-12-22T23:30:00.000Z");
  const condition = ruleWhere("salts", lateEvening, cleanupConfig(off), off);
  assert.equal(matches(condition, "day", "2026-12-22"), true);
  assert.equal(matches(condition, "day", "2026-12-23"), false);
});

test("without settings the optional rules are off", async () => {
  const { cleanupConfig } = await load();
  for (const env of [off, { CLEANUP_MAIL_LOG_DAYS: "" }]) {
    const config = cleanupConfig(env);
    assert.deepEqual(config.problems, []);
    assert.deepEqual(Object.values(config.days), [null, null, null, null, null]);
  }
  for (const rule of [
    "unconfirmedAccounts",
    "mailLog",
    "stripeEvents",
    "auditLog",
    "banReasons",
  ])
    assert.equal(await where(rule, off), null, rule);
});

test("each optional period is applied to the moment", async () => {
  assert.deepEqual(around(await where("unconfirmedAccounts"), "createdAt", ago(30)), olderThan);
  assert.deepEqual(around(await where("mailLog"), "createdAt", ago(90)), olderThan);
  assert.deepEqual(around(await where("stripeEvents"), "processedAt", ago(60)), olderThan);
  assert.deepEqual(around(await where("auditLog"), "createdAt", ago(365)), olderThan);
  assert.deepEqual(around(await where("banReasons"), "createdAt", ago(7)), olderThan);
});

test("an invalid value switches its rule off and is named", async () => {
  const { cleanupConfig } = await load();
  for (const value of ["0", "-1", "1.5", "30d", "1e3", " 30", "030", "36501", "never"]) {
    const config = cleanupConfig({ ...all, CLEANUP_MAIL_LOG_DAYS: value });
    assert.equal(config.days.mailLog, null, value);
    assert.equal(config.days.auditLog, 365, "other rules keep their period");
    assert.equal(config.problems.length, 1, value);
    assert.match(config.problems[0], /CLEANUP_MAIL_LOG_DAYS/);
  }
  assert.equal(cleanupConfig({ CLEANUP_MAIL_LOG_DAYS: "1" }).days.mailLog, 1);
  assert.equal(cleanupConfig({ CLEANUP_MAIL_LOG_DAYS: "36500" }).days.mailLog, 36500);
});

test("processed Stripe events cannot be deleted while Stripe may send them again", async () => {
  const { cleanupConfig, minStripeEventDays } = await load();
  // Retries run for three days, a resend by hand works for 30, and refused
  // events are shown for seven.
  assert.equal(minStripeEventDays, 30);
  const period = (value) => cleanupConfig({ CLEANUP_STRIPE_EVENT_DAYS: value });
  assert.equal(period("29").days.stripeEvents, null);
  assert.match(period("29").problems[0], /at least 30/);
  assert.equal(period("30").days.stripeEvents, 30);
  assert.equal(period("31").days.stripeEvents, 31);
});

test("a misspelled setting is reported", async () => {
  const { cleanupConfig } = await load();
  const config = cleanupConfig({ CLEANUP_AUDIT_DAYS: "30" });
  assert.equal(config.days.auditLog, null);
  assert.match(config.problems[0], /CLEANUP_AUDIT_DAYS/);
});

test("only accounts that never were anything are due", async () => {
  const condition = await where("unconfirmedAccounts", {
    ...all,
    ADMIN_EMAIL: " Admin@Example.com ",
  });
  assert.equal(condition.emailVerified, false);
  assert.equal(condition.banned, false, "a ban must outlive the cleanup");
  assert.deepEqual(condition.role, { not: "admin" });
  assert.deepEqual(condition.email, { not: "admin@example.com" });
  assert.deepEqual(condition.orders, { none: {} });
  assert.deepEqual(condition.sessions, { none: { expiresAt: { gte: now } } });
  assert.deepEqual(condition.OR, [
    { cart: { is: null } },
    { cart: { is: { items: { none: {} } } } },
  ]);
});

/** The models of prisma/schema.prisma. */
const models = () =>
  [
    ...readFileSync(new URL("../prisma/schema.prisma", import.meta.url), "utf8")
      .matchAll(/^model\s+(\w+)\s*\{/gm),
  ].map((match) => match[1]);

test("every model has a retention rule and a reason", async () => {
  const { modelRetention } = await load();
  assert.deepEqual(
    Object.keys(modelRetention).sort(),
    models().sort(),
    "classify a new model in modelRetention (lib/cleanup-rules.ts) and docs/loeschkonzept.md",
  );
  for (const [model, entry] of Object.entries(modelRetention)) {
    assert.ok(["default", "optional", "cascade", "kept", "files"].includes(entry.handling), model);
    assert.ok(entry.reason.length > 10, model);
  }
});

test("orders are kept, and no rule targets a kept model", async () => {
  const { modelRetention, cleanupRules } = await load();
  assert.equal(modelRetention.Order.handling, "kept");
  assert.equal(modelRetention.OrderItem.handling, "kept");
  for (const [id, rule] of Object.entries(cleanupRules)) {
    const { handling } = modelRetention[rule.model];
    assert.equal(handling, rule.setting ? "optional" : "default", id);
  }
});

test("a preview can try periods, and nothing else, from the address", async () => {
  const { previewEnv } = await load();
  const env = { CLEANUP_MAIL_LOG_DAYS: "90", ADMIN_EMAIL: "admin@example.com" };
  assert.deepEqual(
    previewEnv(env, {
      CLEANUP_MAIL_LOG_DAYS: "30",
      CLEANUP_AUDIT_LOG_DAYS: "",
      CLEANUP_STRIPE_EVENT_DAYS: ["40", "50"],
      CLEANUP_UNKNOWN_DAYS: "1",
      ADMIN_EMAIL: "other@example.com",
    }),
    { CLEANUP_MAIL_LOG_DAYS: "30", ADMIN_EMAIL: "admin@example.com" },
  );
});

test("the account rule is off while a log that protects accounts is kept shorter", async () => {
  const { cleanupConfig } = await load();
  const config = (extra) =>
    cleanupConfig({ CLEANUP_UNCONFIRMED_ACCOUNT_DAYS: "30", ...extra });
  for (const name of ["CLEANUP_MAIL_LOG_DAYS", "CLEANUP_AUDIT_LOG_DAYS"]) {
    const shorter = config({ [name]: "29" });
    assert.equal(shorter.days.unconfirmedAccounts, null, name);
    assert.equal(shorter.problems.length, 1, name);
    assert.match(shorter.problems[0], /CLEANUP_UNCONFIRMED_ACCOUNT_DAYS/);
    assert.match(shorter.problems[0], new RegExp(name));
    for (const value of ["30", "31"]) {
      const kept = config({ [name]: value });
      assert.equal(kept.days.unconfirmedAccounts, 30, value);
      assert.deepEqual(kept.problems, []);
    }
  }
  // The log periods themselves still apply.
  assert.equal(config({ CLEANUP_MAIL_LOG_DAYS: "1" }).days.mailLog, 1);
  const invalid = config({ CLEANUP_MAIL_LOG_DAYS: "x" });
  assert.equal(invalid.days.unconfirmedAccounts, 30, "an off log deletes nothing");
});
