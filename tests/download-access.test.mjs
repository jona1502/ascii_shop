import test from "node:test";
import assert from "node:assert/strict";

// Who may download: test orders lose their access once the key is live.
const loadStatus = () => import("../lib/order-status.ts");
const loadAdmin = () => import("../lib/order-admin-rules.ts");
const loadMode = () => import("../lib/stripe-mode.ts");

const testEnv = { STRIPE_SECRET_KEY: "sk_test_x" };
const liveEnv = { STRIPE_SECRET_KEY: "sk_live_x", STRIPE_LIVE_MODE: "true" };
// The key decides alone: closing the switch must not reopen test downloads.
const offEnv = { STRIPE_SECRET_KEY: "rk_live_x", STRIPE_LIVE_MODE: "false" };

const order = (stripeSessionId, status = "PAID") => ({
  stripeSessionId,
  status,
  email: "a@example.com",
});

test("a test order has no downloads while the key is live", async () => {
  const { canDownload } = await loadStatus();
  for (const env of [liveEnv, offEnv]) {
    assert.equal(canDownload(order("cs_test_1"), env), false);
    assert.equal(canDownload(order("cs_test_1", "PARTIALLY_REFUNDED"), env), false);
    assert.equal(canDownload(order("cs_live_1"), env), true);
    assert.equal(canDownload(order("cs_live_1", "REFUNDED"), env), false);
  }
});

test("in test mode the status alone decides", async () => {
  const { canDownload } = await loadStatus();
  for (const env of [testEnv, {}])
    for (const id of ["cs_test_1", "cs_live_1"]) {
      assert.equal(canDownload(order(id), env), true);
      assert.equal(canDownload(order(id, "DISPUTED"), env), false);
    }
});

test("queries restrict downloads in the same way", async () => {
  const { downloadableWhere, downloadStatuses } = await loadStatus();
  const status = { in: [...downloadStatuses] };
  assert.deepEqual(downloadableWhere(testEnv), { status });
  assert.deepEqual(downloadableWhere(liveEnv), {
    status,
    NOT: { stripeSessionId: { startsWith: "cs\\_test\\_" } },
  });
});

test("the admin learns why a test order gets no links or mail", async () => {
  const { paidBlocker, mailBlocker } = await loadAdmin();
  assert.match(paidBlocker(order("cs_test_1"), liveEnv), /test mode/);
  assert.match(mailBlocker(order("cs_test_1"), liveEnv), /test mode/);
  assert.equal(paidBlocker(order("cs_live_1"), liveEnv), null);
  assert.equal(mailBlocker(order("cs_test_1"), testEnv), null);
  // The status is the first reason.
  assert.match(paidBlocker(order("cs_test_1", "REFUNDED"), liveEnv), /paid/i);
});

test("test orders are not listed as waiting for a mail when live", async () => {
  const { unsentMailWhere } = await loadAdmin();
  const { downloadableWhere } = await loadStatus();
  for (const env of [testEnv, liveEnv]) {
    const where = unsentMailWhere(env);
    assert.deepEqual(where, {
      ...downloadableWhere(env),
      mailedAt: null,
      AND: where.AND,
    });
  }
});

test("an anonymized order is not waiting for a mail", async () => {
  const { unsentMailWhere } = await loadAdmin();
  const { downloadableWhere } = await loadStatus();
  for (const env of [testEnv, liveEnv]) {
    const where = unsentMailWhere(env);
    assert.deepEqual(where.AND.slice(0, 1), [
      {
        NOT: {
          email: { endsWith: "@anonymized.invalid", mode: "insensitive" },
        },
      },
    ]);
    // The test order filter of a live shop has to survive next to it.
    for (const [key, value] of Object.entries(downloadableWhere(env)))
      assert.deepEqual(where[key], value);
  }
});

test("a refused live event is shown before any test event", async () => {
  const { refusedEventQuery } = await loadMode();
  const query = refusedEventQuery(new Date("2026-12-22T12:00:00Z"));
  assert.deepEqual(query.orderBy, [
    { refusedLivemode: "desc" },
    { createdAt: "desc" },
  ]);
  assert.deepEqual(query.where, {
    processedAt: null,
    refusedLivemode: { not: null },
    createdAt: { gte: new Date("2026-12-15T12:00:00Z") },
  });
});
