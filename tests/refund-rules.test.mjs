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

test("downloads stay for paid and partially refunded orders only", async () => {
  const { hasDownloads } = await loadStatus();
  for (const status of ["PAID", "PARTIALLY_REFUNDED"])
    assert.equal(hasDownloads(status), true, status);
  for (const status of ["PENDING", "REFUNDED", "DISPUTED"])
    assert.equal(hasDownloads(status), false, status);
});

test("a partial and then a full refund follow the cumulative amount", async () => {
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

test("replayed and older refund events never lower the amount", async () => {
  const rules = await load();
  const state = replay(rules, [
    ["refund", 900],
    ["refund", 300],
    ["refund", 900],
  ]);
  assert.equal(state.status, "REFUNDED");
  assert.equal(state.refundedAmount, 900);
});

test("a refund is capped at the order total", async () => {
  const rules = await load();
  assert.equal(replay(rules, [["refund", 5000]]).refundedAmount, 900);
});

test("an open dispute blocks, a won one restores the refund status", async () => {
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

test("a lost dispute counts as refunded money", async () => {
  const rules = await load();
  const state = replay(rules, [
    ["opened", "du_1"],
    ["closed", lost],
  ]);
  assert.equal(state.status, "REFUNDED");
  assert.equal(state.refundedAmount, 900);
  assert.equal(state.disputeLostAmount, 900);
});

test("a lost dispute after a partial refund adds up in any order", async () => {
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

test("a partly lost dispute still ends the access", async () => {
  const rules = await load();
  const state = replay(rules, [["closed", { ...lost, amount: 300 }]]);
  assert.equal(state.status, "REFUNDED");
  assert.equal(state.refundedAmount, 300);
});

test("a late dispute event does not reopen a closed dispute", async () => {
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

test("an inquiry closed without loss can still be lost later", async () => {
  const rules = await load();
  const state = replay(rules, [
    ["opened", "du_1"],
    ["closed", won],
    ["closed", lost],
  ]);
  assert.equal(state.status, "REFUNDED");
});

test("another dispute opens again after a closed one", async () => {
  const rules = await load();
  assert.equal(
    replay(rules, [
      ["closed", won],
      ["opened", "du_2"],
    ]).status,
    "DISPUTED",
  );
});

const order = {
  status: "PAID",
  paymentIntentId: "pi_1",
  total: 900,
  refundedAmount: 0,
};

test("the admin can refund what is left of a paid order", async () => {
  const { refundBlocker, remainingRefund } = await load();
  assert.equal(remainingRefund({ total: 900, refundedAmount: 300 }), 600);
  assert.equal(refundBlocker(order), null);
  assert.equal(
    refundBlocker({
      ...order,
      status: "PARTIALLY_REFUNDED",
      refundedAmount: 300,
    }),
    null,
  );
});

test("some orders cannot be refunded", async () => {
  const { refundBlocker } = await load();
  assert.match(
    refundBlocker({ ...order, paymentIntentId: null }),
    /no Stripe payment/,
  );
  assert.match(refundBlocker({ ...order, status: "DISPUTED" }), /disputed/);
  assert.match(refundBlocker({ ...order, status: "REFUNDED" }), /refunded/);
  assert.match(
    refundBlocker({ ...order, refundedAmount: 900 }),
    /refunded/,
  );
  assert.match(refundBlocker({ ...order, status: "PENDING" }), /not paid/);
});

test("a typed euro amount becomes cents", async () => {
  const { parseEuroAmount } = await load();
  assert.equal(parseEuroAmount("3"), 300);
  assert.equal(parseEuroAmount(" 3.5 "), 350);
  assert.equal(parseEuroAmount("3,05"), 305);
  assert.equal(parseEuroAmount("0.29"), 29);
  for (const bad of ["", "0", "0.00", "-1", "1.234", "1e3", "abc", "1.000,00"])
    assert.equal(parseEuroAmount(bad), null, bad);
});

test("a refund request is checked against what remains", async () => {
  const { parseRefundRequest } = await load();
  const partly = {
    ...order,
    status: "PARTIALLY_REFUNDED",
    refundedAmount: 300,
  };
  assert.deepEqual(
    parseRefundRequest({ amount: 600, refundedAmount: 300 }, partly),
    { ok: true, amount: 600 },
  );
  for (const amount of [601, 0, -1, 1.5, "600", undefined]) {
    const result = parseRefundRequest({ amount, refundedAmount: 300 }, partly);
    assert.equal(result.ok, false, String(amount));
    assert.equal(result.status, 400, String(amount));
  }
});

test("a request made on an outdated page is refused", async () => {
  const { parseRefundRequest } = await load();
  const partly = { ...order, refundedAmount: 300 };
  const result = parseRefundRequest({ amount: 300, refundedAmount: 0 }, partly);
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
});

test("the same request has the same key until something changes", async () => {
  const { refundIdempotencyKey } = await load();
  const key = refundIdempotencyKey("o1", 0, 300, 0);
  assert.equal(refundIdempotencyKey("o1", 0, 300, 0), key);
  for (const other of [
    refundIdempotencyKey("o2", 0, 300, 0),
    refundIdempotencyKey("o1", 300, 300, 0),
    refundIdempotencyKey("o1", 0, 200, 0),
    // Stripe repeats a rejection for its key, so a new try needs a new one.
    refundIdempotencyKey("o1", 0, 300, 1),
  ])
    assert.notEqual(other, key);
});

test("an inquiry blocks downloads like a dispute", async () => {
  const rules = await load();
  const state = rules.afterDisputeOpened(paid, "du_1", true);
  assert.equal(state.status, "DISPUTED");
  assert.equal(state.disputeState, "inquiry");
  const won_ = rules.afterDisputeClosed({ ...paid, ...state }, won);
  assert.equal(won_.status, "PAID");
});

test("an escalated inquiry never goes back to being one", async () => {
  const rules = await load();
  const inquiry = rules.afterDisputeOpened(paid, "du_1", true);
  const open = rules.afterDisputeOpened({ ...paid, ...inquiry }, "du_1");
  assert.equal(open.disputeState, "open");
  const late = rules.afterDisputeOpened({ ...paid, ...open }, "du_1", true);
  assert.equal(late.disputeState, "open");
  const settled = rules.afterDisputeClosed({ ...paid, ...inquiry }, won);
  const again = rules.afterDisputeOpened(
    { ...paid, ...settled },
    "du_1",
    true,
  );
  assert.equal(again.disputeState, "won");
});

test("an inquiry can be refunded, a dispute cannot", async () => {
  const { refundBlocker } = await load();
  const disputed = { ...order, status: "DISPUTED" };
  assert.equal(
    refundBlocker({ ...disputed, disputeState: "inquiry" }),
    null,
  );
  assert.match(
    refundBlocker({ ...disputed, disputeState: "open" }),
    /disputed/,
  );
  assert.match(
    refundBlocker({
      ...disputed,
      disputeState: "inquiry",
      refundedAmount: 900,
    }),
    /refunded/,
  );
});

test("Stripe and the shop must agree on what was refunded", async () => {
  const { stripeAgrees } = await load();
  const partly = { refundedAmount: 300, disputeLostAmount: 0 };
  assert.equal(stripeAgrees(partly, 300), true);
  assert.equal(stripeAgrees(partly, 500), false);
  assert.equal(stripeAgrees(partly, 0), false);
  // A lost dispute is booked by the shop, but is no refund in Stripe.
  assert.equal(
    stripeAgrees({ refundedAmount: 500, disputeLostAmount: 200 }, 300),
    true,
  );
});

test("a failed or cancelled refund returned no money", async () => {
  const { refundFailed } = await load();
  for (const status of ["failed", "canceled"])
    assert.equal(refundFailed(status), true, status);
  for (const status of ["succeeded", "pending", "requires_action", null])
    assert.equal(refundFailed(status), false, String(status));
});

test("a free order is paid, not refunded", async () => {
  const { paymentStatusOf } = await import("../lib/refund-rules.ts");
  assert.equal(
    paymentStatusOf({
      total: 0,
      refundedAmount: 0,
      disputeId: null,
      disputeState: null,
      disputeLostAmount: 0,
    }),
    "PAID",
  );
});
