import test from "node:test";
import assert from "node:assert/strict";
import { fakeDb } from "./helpers/fake-db.mjs";

const load = () => import("../lib/cleanup-schedule.ts");
const daily = () => import("../lib/cleanup-daily.ts");

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const now = new Date("2026-12-22T12:00:00.000Z");
const ago = (ms) => new Date(now.getTime() - ms).toISOString();

const done = (day, extra = {}) => ({
  since: ago(100 * HOUR),
  doneDay: day,
  lastSuccessAt: ago(HOUR),
  lastAttemptAt: ago(HOUR),
  lastResult: "ok",
  deleted: { sessions: 2, pageViews: 3 },
  ...extra,
});

test("one run per calendar day in Berlin", async () => {
  const { runDue } = await load();
  assert.equal(runDue(null, now), true);
  assert.equal(runDue(done("2026-12-22"), now), false);
  assert.equal(runDue(done("2026-12-21"), now), true);
  // Midnight in Berlin is 23:00 UTC in winter.
  const before = new Date("2026-12-22T22:59:59.999Z");
  assert.equal(runDue(done("2026-12-22"), before), false);
  assert.equal(runDue(done("2026-12-22"), new Date(before.getTime() + 1)), true);
  // After days of downtime the run is caught up once.
  assert.equal(runDue(done("2026-11-01"), now), true);
});

test("a running process is left alone until it stops reporting", async () => {
  const { runDue, leaseMs } = await load();
  const running = (silent) =>
    done("2026-12-21", {
      run: { id: "x", startedAt: ago(HOUR), aliveAt: ago(silent) },
    });
  assert.equal(leaseMs, 5 * MINUTE);
  assert.equal(runDue(running(leaseMs - 1), now), false);
  assert.equal(runDue(running(leaseMs), now), true);
  assert.equal(runDue(running(leaseMs + 1), now), true);
});

test("a failed run is tried again after an hour", async () => {
  const { runDue, retryMs } = await load();
  const failed = (since) =>
    done("2026-12-21", { lastResult: "failed", lastAttemptAt: ago(since) });
  assert.equal(retryMs, HOUR);
  assert.equal(runDue(failed(retryMs - 1), now), false);
  assert.equal(runDue(failed(retryMs), now), true);
  assert.equal(runDue(failed(retryMs + 1), now), true);
  // A new day does not wait for the failure of the last one.
  const afterMidnight = new Date("2026-12-22T23:05:00.000Z");
  const lateFailure = done("2026-12-21", {
    lastResult: "failed",
    lastAttemptAt: "2026-12-22T22:55:00.000Z",
  });
  assert.equal(runDue(lateFailure, afterMidnight), true);
});

const config = { days: {}, problems: [] };

test("the health line says how the run went", async () => {
  const { assessCleanup, cleanupNeedsAlert } = await load();
  const level = (status, settings = config) =>
    assessCleanup(settings, status, now).level;
  assert.equal(level(null), "pending");
  assert.equal(level(done("2026-12-22")), "ok");
  assert.match(assessCleanup(config, done("2026-12-22"), now).detail, /5 rows/);
  const failed = done("2026-12-21", {
    lastResult: "failed",
    error: "sessions (P2010)",
  });
  assert.equal(level(failed), "failed");
  assert.match(assessCleanup(config, failed, now).detail, /sessions \(P2010\)/);

  const silent = (ms) => done("2026-12-20", { lastSuccessAt: ago(ms) });
  assert.equal(level(silent(48 * HOUR - 1)), "ok");
  assert.equal(level(silent(48 * HOUR)), "ok");
  assert.equal(level(silent(48 * HOUR + 1)), "stale");

  const invalid = { days: {}, problems: ["CLEANUP_X is not a known setting."] };
  assert.equal(level(done("2026-12-22"), invalid), "invalid");
  assert.match(assessCleanup(invalid, done("2026-12-22"), now).detail, /CLEANUP_X/);
  assert.equal(level(failed, invalid), "failed");
  assert.match(assessCleanup(invalid, failed, now).detail, /CLEANUP_X/);

  for (const value of ["failed", "stale", "invalid"])
    assert.equal(cleanupNeedsAlert(value), true, value);
  for (const value of ["ok", "pending"])
    assert.equal(cleanupNeedsAlert(value), false, value);
});

const old = new Date("2020-01-01T00:00:00.000Z");

const run = async (fake, extra = {}) => {
  const { runDailyCleanup } = await daily();
  fake.options.databaseNow ??= now;
  return runDailyCleanup(fake.db, {
    env: {},
    clock: () => now,
    pauseMs: 0,
    ...extra,
  });
};

test("the day is run once, also when asked again", async () => {
  const { readCleanupStatus } = await daily();
  const fake = fakeDb({ session: [{ id: "s", expiresAt: old }] });
  const first = await run(fake);
  assert.equal(first.deleted.sessions, 1);
  assert.equal(await run(fake), null);

  const status = await readCleanupStatus(fake.db);
  assert.equal(status.doneDay, "2026-12-22");
  assert.equal(status.lastResult, "ok");
  assert.equal(status.deleted.sessions, 1);
  assert.equal(status.run, undefined);
});

test("a failure is stored and the day stays open", async () => {
  const { readCleanupStatus } = await daily();
  const fake = fakeDb({ session: [{ id: "s", expiresAt: old }] });
  fake.fail.set("session.deleteMany", new TypeError("secret@example.com"));
  await run(fake);
  const status = await readCleanupStatus(fake.db);
  assert.equal(status.lastResult, "failed");
  assert.equal(status.error, "sessions (TypeError)");
  assert.equal(status.doneDay, undefined);
});

test("a run that was taken over writes no result", async () => {
  const { readCleanupStatus } = await daily();
  const fake = fakeDb({
    session: [{ id: "a", expiresAt: old }, { id: "b", expiresAt: old }],
  });
  const other = { id: "other", startedAt: now.toISOString(), aliveAt: now.toISOString() };
  const takeOver = fake.db.session.deleteMany;
  const stolen = new Proxy(fake.db, {
    get(target, name) {
      if (name === "$transaction") return async (work) => work(stolen);
      if (name !== "session") return target[name];
      return {
        findMany: target.session.findMany,
        async deleteMany(args) {
          fake.table("setting")[0].value.run = other;
          return takeOver(args);
        },
      };
    },
  });
  const { runDailyCleanup } = await daily();
  fake.options.databaseNow = now;
  const result = await runDailyCleanup(stolen, {
    env: {},
    clock: () => now,
    batchSize: 1,
    pauseMs: 0,
  });
  assert.equal(result.stopped, true);
  const status = await readCleanupStatus(fake.db);
  assert.deepEqual(status.run, other);
  assert.equal(status.lastResult, undefined);
});

/** Runs `change` before the nth transaction: 1 is the claim, 2 the result. */
const beforeTransaction = (fake, nth, change) => {
  let count = 0;
  fake.before.set("$transaction", () => {
    if (++count === nth) change();
  });
};

test("the status is only written under the database lock", async () => {
  const fake = fakeDb({ session: [{ id: "s", expiresAt: old }] });
  fake.before.set("$transaction", () => fake.calls.push({ model: "$transaction" }));
  await run(fake);
  const writes = fake.calls.flatMap((call, index) =>
    call.model === "setting" && call.method === "upsert" ? [index] : [],
  );
  // The claim, one heartbeat and the result.
  assert.equal(writes.length, 3);
  for (const index of writes) {
    const start = fake.calls.map((c) => c.model).lastIndexOf("$transaction", index);
    const [lock, read] = fake.calls.slice(start + 1, index);
    assert.match(lock.sql ?? "", /pg_advisory_xact_lock/);
    assert.equal(read.method, "findUnique");
  }
});

test("a day claimed or done by another process meanwhile is left alone", async () => {
  const others = [
    done("2026-12-22"),
    done("2026-12-21", {
      run: { id: "x", startedAt: now.toISOString(), aliveAt: now.toISOString() },
    }),
  ];
  for (const value of others) {
    const fake = fakeDb({ session: [{ id: "s", expiresAt: old }] });
    beforeTransaction(fake, 1, () =>
      fake.table("setting").push({ key: "cleanupStatus", value }),
    );
    assert.equal(await run(fake), null);
    assert.equal(fake.table("session").length, 1);
    assert.deepEqual(fake.table("setting")[0].value, value);
  }
});

test("a claim lost after the last batch writes no result", async () => {
  const { readCleanupStatus } = await daily();
  const fake = fakeDb();
  const other = { id: "other", startedAt: now.toISOString(), aliveAt: now.toISOString() };
  beforeTransaction(fake, 2, () => {
    fake.table("setting")[0].value.run = other;
  });
  await run(fake);
  const status = await readCleanupStatus(fake.db);
  assert.deepEqual(status.run, other);
  assert.equal(status.lastResult, undefined);
  assert.equal(status.doneDay, undefined);
});

test("a run across midnight counts for the day it started", async () => {
  const { readCleanupStatus } = await daily();
  const fake = fakeDb();
  // 23:59 and 00:05 in Berlin.
  let time = new Date("2026-12-22T22:59:00.000Z");
  const end = new Date("2026-12-22T23:05:00.000Z");
  fake.options.databaseNow = time;
  beforeTransaction(fake, 2, () => (time = end));
  await run(fake, { clock: () => time });
  const status = await readCleanupStatus(fake.db);
  assert.equal(status.doneDay, "2026-12-22");
  assert.equal(status.lastSuccessAt, end.toISOString());
});

test("the operator is mailed at most once a day", async () => {
  const { alertMail, alertWindowMs } = await import("../lib/notify-rules.ts");
  assert.equal(alertWindowMs.cleanup, 24 * HOUR);
  const mail = alertMail(
    "cleanup",
    { cleanup: "Last attempt failed: sessions (P2010)." },
    "https://shop.example",
  );
  assert.match(mail.subject, /cleanup/i);
  assert.match(mail.lines.join("\n"), /sessions \(P2010\)/);
  assert.equal(mail.url, "https://shop.example/admin/settings/health");
});

test("a lease or a failure from the future does not block the runs", async () => {
  const { runDue, leaseMs, retryMs } = await load();
  const running = (silent) =>
    done("2026-12-21", {
      run: { id: "x", startedAt: ago(silent), aliveAt: ago(silent) },
    });
  assert.equal(runDue(running(-(leaseMs - 1)), now), false);
  assert.equal(runDue(running(-leaseMs), now), true);
  assert.equal(runDue(running(-30 * 24 * HOUR), now), true);
  const failed = (since) =>
    done("2026-12-21", { lastResult: "failed", lastAttemptAt: ago(since) });
  assert.equal(runDue(failed(-(retryMs - 1)), now), false);
  assert.equal(runDue(failed(-retryMs), now), true);
});

test("a clock that differs from the database deletes nothing", async () => {
  const { maxClockSkewMs } = await load();
  const { readCleanupStatus } = await daily();
  assert.equal(maxClockSkewMs, 5 * MINUTE);
  for (const skew of [-maxClockSkewMs - 1, maxClockSkewMs + 1]) {
    const fake = fakeDb({ session: [{ id: "s", expiresAt: old }] });
    fake.options.databaseNow = new Date(now.getTime() + skew);
    const result = await run(fake);
    assert.deepEqual(result.failed, [{ rule: "clock", error: "CLOCK_SKEW" }], `${skew}`);
    assert.equal(fake.table("session").length, 1);
    const status = await readCleanupStatus(fake.db);
    assert.equal(status.error, "clock (CLOCK_SKEW)");
    assert.equal(status.doneDay, undefined);
    assert.equal(status.run, undefined);
  }
  for (const skew of [-maxClockSkewMs, maxClockSkewMs]) {
    const fake = fakeDb({ session: [{ id: "s", expiresAt: old }] });
    fake.options.databaseNow = new Date(now.getTime() + skew);
    assert.equal((await run(fake)).deleted.sessions, 1, `${skew}`);
  }
});
