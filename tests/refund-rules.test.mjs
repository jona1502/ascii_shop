import test from "node:test";
import assert from "node:assert/strict";

// Pure rules for refunds, disputes and the download access they leave.
const load = () => import("../lib/refund-rules.ts");
const loadStatus = () => import("../lib/order-status.ts");

const paid = {
  total: 900,
  refundedAmount: 0,
  disputeId: null,
  disputeState: null,
  disputeLostAmount: 0,
};

/** Applies events in order, the way the webhook stores them. */
function replay(rules, events, start = paid) {
  let state = { ...start, status: "PAID" };
  for (const [kind, data] of events) {
    const next =
      kind === "refund"
        ? rules.afterRefund(state, data)
        : kind === "opened"
          ? rules.afterDisputeOpened(state, data)
          : rules.afterDisputeClosed(state, data);
    state = { ...state, ...next };
  }
  return state;
}

const lost = { disputeId: "du_1", lost: true, amount: 900 };
const won = { disputeId: "du_1", lost: false, amount: 900 };

test("downloads stay for paid and partially refunded orders only", { todo: true }, async () => {
  const { hasDownloads } = await loadStatus();
  for (const status of ["PAID", "PARTIALLY_REFUNDED"])
    assert.equal(hasDownloads(status), true, status);
  for (const status of ["PENDING", "REFUNDED", "DISPUTED"])
    assert.equal(hasDownloads(status), false, status);
});

test("a partial and then a full refund follow the cumulative amount", { todo: true }, async () => {
  const rules = await load();
  const partial = replay(rules, [["refund", 300]]);
  assert.equal(partial.status, "PARTIALLY_REFUNDED");
  assert.equal(partial.refundedAmount, 300);
  const full = replay(rules, [
    ["refund", 300],
    ["refund", 900],
  ]);
  assert.equal(full.status, "REFUNDED");
  assert.equal(full.refundedAmount, 900);
});

test("replayed and older refund events never lower the amount", { todo: true }, async () => {
  const rules = await load();
  const state = replay(rules, [
    ["refund", 900],
    ["refund", 300],
    ["refund", 900],
  ]);
  assert.equal(state.status, "REFUNDED");
  assert.equal(state.refundedAmount, 900);
});

test("a refund is capped at the order total", { todo: true }, async () => {
  const rules = await load();
  assert.equal(replay(rules, [["refund", 5000]]).refundedAmount, 900);
});

test("an open dispute blocks, a won one restores the refund status", { todo: true }, async () => {
  const rules = await load();
  assert.equal(replay(rules, [["opened", "du_1"]]).status, "DISPUTED");
  assert.equal(
    replay(rules, [
      ["opened", "du_1"],
      ["refund", 300],
    ]).status,
    "DISPUTED",
  );
  assert.equal(
    replay(rules, [
      ["opened", "du_1"],
      ["closed", won],
    ]).status,
    "PAID",
  );
  assert.equal(
    replay(rules, [
      ["refund", 300],
      ["opened", "du_1"],
      ["closed", won],
    ]).status,
    "PARTIALLY_REFUNDED",
  );
});

test("a lost dispute counts as refunded money", { todo: true }, async () => {
  const rules = await load();
  const state = replay(rules, [
    ["opened", "du_1"],
    ["closed", lost],
  ]);
  assert.equal(state.status, "REFUNDED");
  assert.equal(state.refundedAmount, 900);
  assert.equal(state.disputeLostAmount, 900);
});

test("a lost dispute after a partial refund adds up in any order", { todo: true }, async () => {
  const rules = await load();
  const rest = { ...lost, amount: 600 };
  for (const events of [
    [
      ["refund", 300],
      ["opened", "du_1"],
      ["closed", rest],
    ],
    [
      ["closed", rest],
      ["refund", 300],
      ["opened", "du_1"],
      ["closed", rest],
    ],
  ]) {
    const state = replay(rules, events);
    assert.equal(state.status, "REFUNDED");
    assert.equal(state.refundedAmount, 900);
    assert.equal(state.disputeLostAmount, 600);
  }
});

test("a partly lost dispute still ends the access", { todo: true }, async () => {
  const rules = await load();
  const state = replay(rules, [["closed", { ...lost, amount: 300 }]]);
  assert.equal(state.status, "REFUNDED");
  assert.equal(state.refundedAmount, 300);
});

test("a late dispute event does not reopen a closed dispute", { todo: true }, async () => {
  const rules = await load();
  assert.equal(
    replay(rules, [
      ["closed", won],
      ["opened", "du_1"],
    ]).status,
    "PAID",
  );
  assert.equal(
    replay(rules, [
      ["closed", lost],
      ["opened", "du_1"],
      ["closed", won],
    ]).status,
    "REFUNDED",
  );
});

test("an inquiry closed without loss can still be lost later", { todo: true }, async () => {
  const rules = await load();
  const state = replay(rules, [
    ["opened", "du_1"],
    ["closed", won],
    ["closed", lost],
  ]);
  assert.equal(state.status, "REFUNDED");
});

test("another dispute opens again after a closed one", { todo: true }, async () => {
  const rules = await load();
  assert.equal(
    replay(rules, [
      ["closed", won],
      ["opened", "du_2"],
    ]).status,
    "DISPUTED",
  );
});
