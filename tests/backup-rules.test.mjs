import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/backup-rules.ts");

const recipient = "age1" + "q".repeat(58);
const env = {
  DATABASE_URL: "postgresql://shop:secret@db:5432/shop",
  R2_ACCOUNT_ID: "account",
  R2_BUCKET_PRIVATE: "shop-files",
  R2_BUCKET_PUBLIC: "shop-previews",
  BACKUP_AGE_RECIPIENT: recipient,
  BACKUP_R2_BUCKET: "shop-backups",
  BACKUP_R2_ACCESS_KEY_ID: "id",
  BACKUP_R2_SECRET_ACCESS_KEY: "key",
};
const at = (iso) => new Date(iso);

test("backups are off without any backup variable", { todo: true }, async () => {
  const { backupConfig } = await load();
  assert.deepEqual(backupConfig({}), { state: "off" });
  assert.deepEqual(
    backupConfig({ R2_ACCOUNT_ID: "a", DATABASE_URL: "x", BACKUP_R2_BUCKET: "" }),
    { state: "off" },
  );
  assert.equal(backupConfig(env).state, "ready");
});

test("an incomplete setup names the missing variables", { todo: true }, async () => {
  const { backupConfig } = await load();
  const config = backupConfig({ ...env, BACKUP_R2_SECRET_ACCESS_KEY: "" });
  assert.equal(config.state, "invalid");
  assert.match(config.problem, /BACKUP_R2_SECRET_ACCESS_KEY/);
});

test("customer file buckets are refused", { todo: true }, async () => {
  const { backupConfig } = await load();
  for (const bucket of ["shop-files", "shop-previews", " Shop-Files "]) {
    const config = backupConfig({ ...env, BACKUP_R2_BUCKET: bucket });
    assert.equal(config.state, "invalid", bucket);
  }
});

test("only an age public key is accepted", { todo: true }, async () => {
  const { backupConfig } = await load();
  for (const value of ["AGE-SECRET-KEY-1" + "Q".repeat(58), "nonsense", "age1short"]) {
    const config = backupConfig({ ...env, BACKUP_AGE_RECIPIENT: value });
    assert.equal(config.state, "invalid");
    assert.doesNotMatch(config.problem, /SECRET-KEY-1Q/);
  }
  // age 1.4 creates post-quantum keys by default, which are much longer.
  const long = "age1pq1" + "q".repeat(1900);
  assert.equal(backupConfig({ ...env, BACKUP_AGE_RECIPIENT: long }).state, "ready");
});

test("only age files count as encrypted", { todo: true }, async () => {
  const { isAgeFile, backupObjectKey } = await load();
  assert.equal(isAgeFile(Buffer.from("age-encryption.org/v1\n-> X25519")), true);
  assert.equal(isAgeFile(Buffer.from("PGDMP\x01\x10")), false);
  assert.equal(isAgeFile(Buffer.alloc(0)), false);
  assert.equal(
    backupObjectKey(at("2026-12-22T02:00:05.123Z")),
    "backups/ascii-shop-2026-12-22T02-00-05-123Z.dump.age",
  );
});

test("the next run is the next 02:00 UTC", { todo: true }, async () => {
  const { nextRun } = await load();
  assert.equal(nextRun(at("2026-12-22T01:59:00Z")).toISOString(), "2026-12-22T02:00:00.000Z");
  assert.equal(nextRun(at("2026-12-22T02:00:00Z")).toISOString(), "2026-12-23T02:00:00.000Z");
  assert.equal(nextRun(at("2026-12-31T23:00:00Z")).toISOString(), "2027-01-01T02:00:00.000Z");
});

test("a missed night run is caught up on start", { todo: true }, async () => {
  const { catchUpDue } = await load();
  const now = at("2026-12-22T12:00:00Z");
  const since = "2026-12-01T00:00:00.000Z";
  assert.equal(catchUpDue(null, now), true);
  assert.equal(catchUpDue({ since }, now), true);
  assert.equal(catchUpDue({ since, lastSuccessAt: "2026-12-22T02:00:00.000Z" }, now), false);
  assert.equal(catchUpDue({ since, lastSuccessAt: "2026-12-20T02:00:00.000Z" }, now), true);
  // Today's run at 02:00 is missing although the last one is only hours old.
  assert.equal(catchUpDue({ since, lastSuccessAt: "2026-12-22T01:00:00.000Z" }, now), true);
});

test("the database URL becomes libpq variables", { todo: true }, async () => {
  const { connectionEnv } = await load();
  assert.deepEqual(
    connectionEnv("postgresql://shop:p%40ss@db:5432/shop?schema=public&sslmode=require"),
    { PGHOST: "db", PGPORT: "5432", PGDATABASE: "shop", PGUSER: "shop", PGPASSWORD: "p@ss", PGSSLMODE: "require" },
  );
  assert.throws(() => connectionEnv("mysql://db/shop"), /PostgreSQL/);
});

test("an attempt keeps the last success", { todo: true }, async () => {
  const { recordAttempt, parseStatus } = await load();
  const first = recordAttempt(null, at("2026-12-20T02:00:00Z"), { ok: true });
  assert.equal(first.lastSuccessAt, "2026-12-20T02:00:00.000Z");
  const second = recordAttempt(first, at("2026-12-21T02:00:00Z"), {
    ok: false,
    error: "Upload failed (AccessDenied)",
  });
  assert.equal(second.lastSuccessAt, first.lastSuccessAt);
  assert.equal(second.since, first.since);
  assert.equal(second.lastResult, "failed");
  assert.deepEqual(parseStatus(JSON.parse(JSON.stringify(second))), second);
  assert.equal(parseStatus(null), null);
  assert.equal(parseStatus("ok"), null);
  assert.equal(parseStatus({ lastResult: "ok" }), null);
});

test("the assessment warns after 48 hours and after a failure", { todo: true }, async () => {
  const { assessBackup, backupConfig } = await load();
  const ready = backupConfig(env);
  const now = at("2026-12-22T12:00:00Z");
  const since = "2026-12-01T00:00:00.000Z";
  const ok = { since, lastResult: "ok", lastSuccessAt: "2026-12-22T02:00:00.000Z" };

  assert.equal(assessBackup({ state: "off" }, ok, now).level, "off");
  assert.match(assessBackup({ state: "off" }, null, now).detail, /not configured/i);
  assert.equal(assessBackup({ state: "invalid", problem: "x" }, ok, now).level, "invalid");
  assert.equal(assessBackup(ready, null, now).level, "pending");
  assert.equal(assessBackup(ready, ok, now).level, "ok");
  assert.equal(
    assessBackup(ready, { ...ok, lastSuccessAt: "2026-12-20T11:59:00.000Z" }, now).level,
    "stale",
  );
  assert.equal(assessBackup(ready, { since }, now).level, "stale");
  assert.equal(
    assessBackup(ready, { since: "2026-12-22T00:00:00.000Z" }, now).level,
    "pending",
  );
  const failed = assessBackup(
    ready,
    { ...ok, lastResult: "failed", error: "pg_dump failed" },
    now,
  );
  assert.equal(failed.level, "failed");
  assert.match(failed.detail, /pg_dump failed/);
});
