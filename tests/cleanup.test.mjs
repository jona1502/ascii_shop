import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fakeDb } from "./helpers/fake-db.mjs";

const load = () => import("../lib/cleanup.ts");
const rules = () => import("../lib/cleanup-rules.ts");

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2026-12-22T12:00:00.000Z");
const old = new Date("2020-01-01T00:00:00.000Z");
const recent = new Date(now.getTime() - DAY);
const later = new Date(now.getTime() + DAY);

const all = {
  CLEANUP_UNCONFIRMED_ACCOUNT_DAYS: "30",
  CLEANUP_MAIL_LOG_DAYS: "90",
  CLEANUP_STRIPE_EVENT_DAYS: "60",
  CLEANUP_AUDIT_LOG_DAYS: "365",
  CLEANUP_BAN_REASON_DAYS: "7",
};

const account = (id, extra = {}) => ({
  id,
  email: `${id}@example.com`,
  emailVerified: false,
  banned: false,
  role: "user",
  createdAt: old,
  ...extra,
});

/** One row that is due in every table the run may touch, and an order. */
const everything = () => ({
  session: [{ id: "s", expiresAt: old }],
  verification: [{ id: "v", value: "nobody", identifier: "x", expiresAt: old }],
  rateLimit: [{ key: "r", expiresAt: old }],
  downloadLink: [{ id: "l", expiresAt: old }],
  downloadEvent: [{ id: "e", createdAt: old }],
  pageView: [{ id: "p", createdAt: old }],
  campaignPurchase: [{ day: "2020-01-01", channel: "tiktok" }],
  analyticsSalt: [{ day: "2020-01-01" }],
  user: [account("u")],
  emailLog: [{ id: "m", createdAt: old, userId: "u", orderId: null }],
  stripeEvent: [{ id: "evt", processedAt: old }],
  auditLog: [
    {
      id: "a1",
      action: "customer.ban",
      targetType: "user",
      targetId: "gone",
      createdAt: recent,
      before: { banned: false, banReason: null },
      after: { banned: true, banReason: "Name in free text" },
    },
    {
      id: "a2",
      action: "customer.anonymize",
      targetType: "user",
      targetId: "gone",
      createdAt: new Date(now.getTime() - 8 * DAY),
      before: null,
      after: {},
    },
    { id: "a3", action: "settings.update", createdAt: old },
  ],
  order: [{ id: "o", email: "buyer@example.com" }],
  orderItem: [{ id: "i", orderId: "o" }],
  customOrder: [{ id: "c", status: "DRAFT", orderId: null, updatedAt: old }],
});

async function run(fake, env = all, extra = {}) {
  const { runCleanup } = await load();
  const { cleanupConfig } = await rules();
  return runCleanup(fake.db, {
    now,
    config: cleanupConfig(env),
    env,
    pauseMs: 0,
    ...extra,
  });
}

const modelName = (delegate) => delegate[0].toUpperCase() + delegate.slice(1);

test("the run never touches orders or a model that may not be deleted", { todo: true }, async () => {
  const { modelRetention } = await rules();
  const fake = fakeDb(everything());
  const result = await run(fake);
  assert.deepEqual(result.failed, []);

  const written = new Set();
  for (const { model, method } of fake.writes()) {
    // Raw SQL would get past this test.
    assert.ok(!model.startsWith("$"), method);
    const entry = modelRetention[modelName(model)];
    assert.ok(entry, `${model}.${method}: model is not classified`);
    assert.notEqual(entry.handling, "kept", `${model}.${method}`);
    written.add(modelName(model));
  }
  // The other way round: every table that may be cleaned really is.
  const deletable = Object.entries(modelRetention)
    .filter(([, entry]) => ["default", "optional"].includes(entry.handling))
    .map(([model]) => model);
  assert.deepEqual([...written].sort(), deletable.sort());
  assert.equal(fake.table("order").length, 1);
  assert.equal(fake.table("orderItem").length, 1);
});

/**
 * The foreign keys that the database follows when a parent is deleted. Without
 * `onDelete`, Prisma clears an optional relation and blocks a required one.
 */
function cascades(schema) {
  const found = [];
  for (const [, child, body] of schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm))
    for (const [, field, parent, optional, relation] of body.matchAll(
      /^\s+(\w+)\s+(\w+)(\??)\s+@relation\(([^)]*)\)/gm,
    )) {
      // Only the side with the foreign key is followed.
      if (!relation.includes("fields:")) continue;
      const action =
        /onDelete:\s*(\w+)/.exec(relation)?.[1] ?? (optional ? "SetNull" : "Restrict");
      if (["Cascade", "SetNull"].includes(action))
        found.push({ child, field, parent, action });
    }
  return found;
}

test("an optional relation without onDelete counts as clearing", () => {
  const schema = [
    "model Child {",
    "  a Parent? @relation(fields: [aId], references: [id])",
    "  b Parent  @relation(fields: [bId], references: [id])",
    '  c Parent  @relation("c", fields: [cId], references: [id], onDelete: Cascade)',
    "  d Parent? @relation(fields: [dId], references: [id], onDelete: Restrict)",
    "}",
  ].join("\n");
  assert.deepEqual(
    cascades(schema).map(({ field, action }) => `${field} ${action}`),
    ["a SetNull", "c Cascade"],
  );
});

test("no database cascade reaches a kept row except the guarded one", async () => {
  const { modelRetention, cleanupRules } = await rules();
  const schema = readFileSync(new URL("../prisma/schema.prisma", import.meta.url), "utf8");
  const deleted = new Set(Object.values(cleanupRules).map((rule) => rule.model));
  const reached = cascades(schema)
    .filter(({ child, parent }) => deleted.has(parent) && modelRetention[child].handling === "kept")
    .map(({ child, field, parent }) => `${child}.${field} -> ${parent}`);
  // Guarded by `orders: { none: {} }` on the accounts.
  assert.deepEqual(reached, ["Order.user -> User"]);
});

test("rows are deleted in batches", async () => {
  const fake = fakeDb({
    session: Array.from({ length: 25 }, (_, i) => ({
      id: `s${String(i).padStart(2, "0")}`,
      expiresAt: old,
    })),
  });
  let batches = 0;
  const result = await run(fake, {}, { batchSize: 10, onBatch: () => ++batches > 0 });
  assert.equal(result.deleted.sessions, 25);
  assert.equal(fake.table("session").length, 0);
  const sizes = fake
    .writes()
    .filter((call) => call.model === "session")
    .map((call) => call.args.where.AND[1].id.in.length);
  assert.deepEqual(sizes, [10, 10, 5]);
  assert.equal(batches, 3);
});

test("the run stops when another process took it over", async () => {
  const fake = fakeDb({
    session: [{ id: "a", expiresAt: old }, { id: "b", expiresAt: old }],
    pageView: [{ id: "p", createdAt: old }],
  });
  const result = await run(fake, {}, { batchSize: 1, onBatch: () => false });
  assert.equal(result.stopped, true);
  assert.equal(fake.table("session").length, 1);
  assert.equal(fake.table("pageView").length, 1);
});

test("rows that are not due and rules that are off stay", async () => {
  const tables = everything();
  tables.session.push({ id: "live", expiresAt: later });
  const fake = fakeDb(tables);
  const result = await run(fake, { CLEANUP_STRIPE_EVENT_DAYS: "3" });
  assert.equal(result.deleted.sessions, 1);
  assert.equal(fake.table("session").length, 1);
  for (const table of ["user", "emailLog", "stripeEvent"])
    assert.equal(fake.table(table).length, 1, table);
  assert.equal(fake.table("auditLog").length, 3);
  assert.equal(fake.table("auditLog")[0].after.banReason, "Name in free text");
  assert.equal("auditLog" in result.deleted, false);
});

test("a failing table does not stop the others and names no data", async () => {
  const fake = fakeDb(everything());
  const error = Object.assign(new Error("Key (email)=(a@example.com)"), { code: "P2010" });
  fake.fail.set("session.deleteMany", error);
  const result = await run(fake);
  assert.deepEqual(result.failed, [{ rule: "sessions", error: "P2010" }]);
  assert.equal(fake.table("pageView").length, 0);
});

test("an account with any trace stays", async () => {
  const fake = fakeDb({
    user: [
      account("empty"),
      account("guest-order", { email: "Buyer@example.com" }),
      account("in-audit"),
      account("mailed"),
      account("new", { createdAt: recent }),
      account("confirmed", { emailVerified: true }),
    ],
    order: [{ id: "o", email: "buyer@example.com" }],
    auditLog: [
      { id: "a", action: "customer.export", targetType: "user", targetId: "in-audit", createdAt: recent },
    ],
    emailLog: [
      { id: "m1", userId: "mailed", orderId: null, createdAt: recent },
      { id: "m2", userId: "empty", orderId: null, createdAt: old },
    ],
    verification: [
      { id: "v", value: "empty", identifier: "reset-password:t", expiresAt: later },
    ],
  });
  const result = await run(fake, { CLEANUP_UNCONFIRMED_ACCOUNT_DAYS: "30" });
  assert.equal(result.deleted.unconfirmedAccounts, 1);
  assert.deepEqual(
    fake.table("user").map((user) => user.id),
    ["guest-order", "in-audit", "mailed", "new", "confirmed"],
  );
  // Without the account nobody could find these any more.
  assert.deepEqual(fake.table("emailLog").map((mail) => mail.id), ["m1"]);
  assert.equal(fake.table("verification").length, 0);
});

test("the ban reason of an anonymized customer is removed once", async () => {
  const fake = fakeDb(everything());
  const env = { CLEANUP_BAN_REASON_DAYS: "7" };
  const first = await run(fake, env);
  assert.equal(first.deleted.banReasons, 1);
  const [ban, anonymize] = fake.table("auditLog");
  assert.deepEqual(ban.after, { banned: true, banReason: null });
  assert.deepEqual(ban.before, { banned: false, banReason: null });
  assert.equal(anonymize.action, "customer.anonymize");
  assert.equal((await run(fake, env)).deleted.banReasons, 0);
});

test("rejected refunds stay while a newer one of the order is kept", async () => {
  const rejected = (id, targetId, createdAt) => ({
    id,
    action: "order.refund_rejected",
    targetType: "order",
    targetId,
    createdAt,
  });
  const fake = fakeDb({
    auditLog: [
      rejected("a", "o1", old),
      rejected("b", "o1", recent),
      rejected("c", "o2", old),
      { id: "d", action: "order.refund", targetType: "order", targetId: "o1", createdAt: old },
    ],
  });
  await run(fake, { CLEANUP_AUDIT_LOG_DAYS: "30" });
  // The count of rejections is part of the idempotency key of the next refund.
  assert.deepEqual(fake.table("auditLog").map((row) => row.id), ["a", "b"]);
});

test("the preview counts and changes nothing", async () => {
  const { previewCleanup } = await load();
  const { cleanupConfig } = await rules();
  const fake = fakeDb(everything());
  const env = { CLEANUP_UNCONFIRMED_ACCOUNT_DAYS: "30" };
  const preview = await previewCleanup(fake.db, {
    now,
    config: cleanupConfig(env),
    env,
  });
  const byRule = Object.fromEntries(preview.map((row) => [row.id, row.rows]));
  assert.equal(byRule.sessions, 1);
  assert.equal(byRule.unconfirmedAccounts, 1);
  assert.equal(byRule.auditLog, null, "off");
  assert.deepEqual(fake.writes(), []);
});

const accounts30 = { CLEANUP_UNCONFIRMED_ACCOUNT_DAYS: "30" };
const oldMail = (userId, extra = {}) => ({
  id: `mail-${userId}`,
  userId,
  orderId: null,
  createdAt: old,
  ...extra,
});
const token = (userId) => ({
  id: `token-${userId}`,
  value: userId,
  identifier: `reset-password:${userId}`,
  expiresAt: later,
});
const ids = (fake, table) => fake.table(table).map((row) => row.id);

test("a short mail log period cannot strip an account of its recent mail", async () => {
  const { previewCleanup } = await load();
  const { cleanupConfig } = await rules();
  const env = { ...accounts30, CLEANUP_MAIL_LOG_DAYS: "1" };
  const fake = fakeDb({
    user: [account("mailed")],
    emailLog: [oldMail("mailed", { createdAt: new Date(now.getTime() - 2 * DAY) })],
  });
  const preview = await previewCleanup(fake.db, { now, config: cleanupConfig(env), env });
  assert.equal(preview.find((row) => row.id === "unconfirmedAccounts").rows, null);
  await run(fake, env);
  await run(fake, env);
  assert.deepEqual(ids(fake, "user"), ["mailed"]);
});

test("a trace that arrives after the read protects the account", async () => {
  const fake = fakeDb({
    user: ["orders", "audited", "mailed", "plain"].map((id) => account(id)),
    emailLog: [oldMail("orders"), oldMail("audited")],
    verification: [token("orders"), token("plain")],
  });
  fake.before.set("$transaction", () => {
    fake.table("order").push({ id: "o", email: "ORDERS@example.com" });
    fake.table("auditLog").push({ id: "a", targetType: "user", targetId: "audited", createdAt: now });
    fake.table("emailLog").push(oldMail("mailed", { createdAt: recent }));
  });
  const result = await run(fake, accounts30);
  assert.equal(result.deleted.unconfirmedAccounts, 1);
  assert.deepEqual(ids(fake, "user"), ["orders", "audited", "mailed"]);
  assert.deepEqual(ids(fake, "emailLog"), ["mail-orders", "mail-audited", "mail-mailed"]);
  assert.deepEqual(ids(fake, "verification"), ["token-orders"]);
});

test("an account confirmed after the read keeps everything", async () => {
  const fake = fakeDb({
    user: [account("confirms"), account("plain")],
    emailLog: [oldMail("confirms"), oldMail("plain")],
    verification: [token("confirms"), token("plain")],
  });
  fake.before.set("$transaction", () => {
    fake.table("user").find((user) => user.id === "confirms").emailVerified = true;
  });
  const result = await run(fake, accounts30);
  assert.equal(result.deleted.unconfirmedAccounts, 1);
  assert.deepEqual(ids(fake, "user"), ["confirms"]);
  assert.deepEqual(ids(fake, "emailLog"), ["mail-confirms"]);
  assert.deepEqual(ids(fake, "verification"), ["token-confirms"]);
});

test("the mail of an order stays when its account goes", async () => {
  const fake = fakeDb({
    user: [account("u")],
    emailLog: [oldMail("u"), oldMail("u", { id: "of-order", orderId: "o" })],
  });
  await run(fake, accounts30);
  assert.deepEqual(ids(fake, "user"), []);
  assert.deepEqual(ids(fake, "emailLog"), ["of-order"]);
});

test("a ban reason stays without a record of an anonymization", async () => {
  const fake = fakeDb({
    auditLog: [
      {
        id: "ban",
        action: "customer.ban",
        targetType: "user",
        targetId: "still-banned",
        createdAt: old,
        after: { banned: true, banReason: "Chargeback" },
      },
    ],
  });
  const result = await run(fake, { CLEANUP_BAN_REASON_DAYS: "7" });
  assert.equal(result.deleted.banReasons, 0);
  assert.equal(fake.table("auditLog")[0].after.banReason, "Chargeback");
});

test("a day of campaign purchases goes as a whole, across batches", async () => {
  const day = (day) =>
    ["tiktok", "instagram", "youtube"].map((channel) => ({ day, channel }));
  const fake = fakeDb({
    campaignPurchase: [
      ...day("2020-01-01"),
      ...day("2020-01-02"),
      ...day("2026-12-21"),
    ],
  });
  const result = await run(fake, {}, { batchSize: 2 });
  assert.deepEqual(result.failed, []);
  assert.equal(result.deleted.campaignPurchases, 6);
  assert.deepEqual(fake.table("campaignPurchase"), day("2026-12-21"));
});

test("only unpaid drafts untouched for 30 days are removed", { todo: true }, async () => {
  const draft = (id, extra = {}) => ({
    id,
    status: "DRAFT",
    orderId: null,
    updatedAt: old,
    ...extra,
  });
  const fake = fakeDb({
    customOrder: [
      draft("stale"),
      draft("touched", { updatedAt: new Date(now.getTime() - 29 * DAY) }),
      draft("linked", { orderId: "o" }),
      draft("paid", { status: "IN_PROGRESS", orderId: "o2" }),
      draft("delivered", { status: "DELIVERED", orderId: "o3" }),
    ],
  });
  const result = await run(fake, {});
  assert.equal(result.deleted.customDrafts, 1);
  assert.deepEqual(
    fake.table("customOrder").map((row) => row.id),
    ["touched", "linked", "paid", "delivered"],
  );
});

test("an account with a custom order is never removed", { todo: true }, async () => {
  const { ruleWhere, cleanupConfig } = await rules();
  const where = ruleWhere("unconfirmedAccounts", now, cleanupConfig(accounts30));
  assert.deepEqual(where.customOrders, { none: {} });
});
