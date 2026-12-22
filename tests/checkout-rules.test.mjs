import test from "node:test";
import assert from "node:assert/strict";

// Payments that are confirmed after the checkout, e.g. SEPA debit: what each
// Stripe event does to the order, in any order and more than once.
const load = () => import("../lib/checkout-rules.ts");
const loadRefunds = () => import("../lib/refund-rules.ts");
const loadStatus = () => import("../lib/order-status.ts");

const completed = "checkout.session.completed";
const succeeded = "checkout.session.async_payment_succeeded";
const failed = "checkout.session.async_payment_failed";

test("an event tells whether the session is paid, pending or failed", async () => {
  const { checkoutOutcome } = await load();
  assert.equal(checkoutOutcome(completed, "paid"), "paid");
  assert.equal(checkoutOutcome(completed, "unpaid"), "pending");
  assert.equal(checkoutOutcome(succeeded, "paid"), "paid");
  assert.equal(checkoutOutcome(failed, "unpaid"), "failed");
  // Nothing may be delivered without "paid", and nothing paid may fail.
  assert.equal(checkoutOutcome(succeeded, "unpaid"), null);
  assert.equal(checkoutOutcome(failed, "paid"), null);
  assert.equal(checkoutOutcome(completed, "no_payment_required"), null);
  assert.equal(checkoutOutcome("checkout.session.expired", "unpaid"), null);
});

/** Applies events to one order the way the webhook stores them. */
async function replay(events) {
  const { orderStep, keepUnpaid } = await load();
  const rules = await loadRefunds();
  const { hasDownloads } = await loadStatus();
  let order = null;
  let delivered = 0;
  for (const [kind, data] of events) {
    if (kind === "refund" || kind === "disputeOpened" || kind === "disputeClosed") {
      // Stripe retries these until the order is stored.
      if (!order) continue;
      const change =
        kind === "refund"
          ? rules.afterRefund(order, data)
          : kind === "disputeOpened"
            ? rules.afterDisputeOpened(order, data)
            : rules.afterDisputeClosed(order, data);
      order = { ...order, ...keepUnpaid(order.status, change) };
    } else {
      const step = orderStep(order, kind);
      if (step === "create")
        order = {
          total: 900,
          refundedAmount: 0,
          disputeId: null,
          disputeState: null,
          disputeLostAmount: 0,
          status: kind === "paid" ? "PAID" : "PENDING",
          paymentFailedAt: kind === "failed" ? new Date() : null,
          mailedAt: null,
        };
      if (step === "confirm")
        order = {
          ...order,
          status: rules.paymentStatusOf(order),
          paymentFailedAt: null,
        };
      if (step === "fail") order = { ...order, paymentFailedAt: new Date() };
    }
    if (order && hasDownloads(order.status) && !order.mailedAt) {
      order.mailedAt = new Date();
      delivered += 1;
    }
  }
  return { order, delivered };
}

function permutations(list) {
  if (list.length < 2) return [list];
  return list.flatMap((item, index) =>
    permutations(list.filter((_, other) => other !== index)).map((rest) => [item, ...rest]),
  );
}

const events = (...kinds) => kinds.map((kind) => [kind]);

test("a delayed payment is delivered once, in any order and repeated", async () => {
  for (const order of permutations(events("pending", "pending", "paid", "paid"))) {
    const result = await replay(order);
    assert.equal(result.order.status, "PAID", String(order));
    assert.equal(result.order.paymentFailedAt, null);
    assert.equal(result.delivered, 1);
  }
});

test("a pending or failed payment never gives access", async () => {
  for (const order of permutations(events("pending", "failed", "pending", "failed"))) {
    const result = await replay(order);
    assert.equal(result.order.status, "PENDING", String(order));
    assert.ok(result.order.paymentFailedAt, String(order));
    assert.equal(result.delivered, 0);
  }
  const waiting = await replay(events("pending", "pending"));
  assert.equal(waiting.order.paymentFailedAt, null);
  assert.equal(waiting.delivered, 0);
});

test("received money wins over a reported failure", async () => {
  for (const order of permutations(events("pending", "failed", "paid"))) {
    const result = await replay(order);
    assert.equal(result.order.status, "PAID", String(order));
    assert.equal(result.order.paymentFailedAt, null);
    assert.equal(result.delivered, 1);
  }
});

test("a settled order is not changed by late checkout events", async () => {
  const { orderStep } = await load();
  for (const status of ["PAID", "PARTIALLY_REFUNDED", "REFUNDED", "DISPUTED"])
    for (const outcome of ["paid", "pending", "failed"])
      assert.equal(orderStep({ status, paymentFailedAt: null }, outcome), "none");
});

test("a refund or dispute before the confirmation gives no access", async () => {
  const dispute = (lost) => ({ disputeId: "du_1", lost, amount: 900 });
  // Stripe allows refunding a debit that is still being processed.
  for (const refund of [300, 900]) {
    const result = await replay([["pending"], ["refund", refund]]);
    assert.equal(result.order.status, "PENDING");
    assert.equal(result.order.refundedAmount, refund);
    assert.equal(result.delivered, 0);
  }
  const closed = await replay([["pending"], ["disputeClosed", dispute(false)]]);
  assert.equal(closed.order.status, "PENDING");
  assert.equal(closed.delivered, 0);

  // The confirmation then applies what was recorded.
  const partial = await replay([["pending"], ["refund", 300], ["paid"]]);
  assert.equal(partial.order.status, "PARTIALLY_REFUNDED");
  assert.equal(partial.delivered, 1);
  const full = await replay([["pending"], ["refund", 900], ["paid"]]);
  assert.equal(full.order.status, "REFUNDED");
  assert.equal(full.delivered, 0);
  const lost = await replay([["pending"], ["disputeClosed", dispute(true)], ["paid"]]);
  assert.equal(lost.order.status, "REFUNDED");
  assert.equal(lost.delivered, 0);
  const open = await replay([["pending"], ["disputeOpened", "du_1"], ["paid"]]);
  assert.equal(open.order.status, "DISPUTED");
  assert.equal(open.delivered, 0);
});

test("a bank return after delivery ends the access", async () => {
  const result = await replay([
    ["pending"],
    ["paid"],
    ["disputeClosed", { disputeId: "du_1", lost: true, amount: 900 }],
    ["pending"],
    ["paid"],
  ]);
  assert.equal(result.order.status, "REFUNDED");
  assert.equal(result.delivered, 1);
});

test("pending and failed payments have their own label", async () => {
  const { statusLabel } = await loadStatus();
  const label = (status, paymentFailedAt = null) => statusLabel({ status, paymentFailedAt });
  assert.equal(label("PENDING"), "Payment pending");
  assert.equal(label("PENDING", new Date()), "Payment failed");
  assert.equal(label("PAID"), "Paid");
  assert.equal(label("REFUNDED"), "Refunded");
});

test("the cart of a checkout is emptied when paid or pending, not when failed", async () => {
  const { orderedWhere } = await loadStatus();
  const where = orderedWhere({ STRIPE_SECRET_KEY: "sk_test_x" });
  assert.deepEqual(where.OR, [
    { status: { in: ["PAID", "PARTIALLY_REFUNDED"] } },
    { status: "PENDING", paymentFailedAt: null },
  ]);
  assert.equal(where.NOT, undefined);
  assert.ok(orderedWhere({ STRIPE_SECRET_KEY: "sk_live_x" }).NOT);
});

test("a customer's order count matches the orders of the CSV export", async () => {
  const { countedOrdersWhere } = await loadStatus();
  const { ordersCsv } = await import("../lib/report-csv.ts");
  const { revenueWhere } = await import("../lib/stripe-mode.ts");
  const statuses = ["PENDING", "PAID", "PARTIALLY_REFUNDED", "REFUNDED", "DISPUTED"];
  const listed = statuses.filter((status) => {
    const csv = ordersCsv([
      {
        id: "o", createdAt: new Date(0), email: "a@example.com", paymentIntentId: null,
        status, country: null, total: 300, subtotal: null, tax: null,
        currency: "eur", refundedAmount: 0, items: [],
      },
    ]);
    return csv.trim().split("\r\n").length > 1;
  });
  for (const env of [
    { STRIPE_SECRET_KEY: "sk_test_x" },
    { STRIPE_SECRET_KEY: "sk_live_x" },
  ]) {
    const { status, ...mode } = countedOrdersWhere(env);
    assert.deepEqual(statuses.filter((value) => value !== status.not), listed);
    // Test orders of a live shop are in neither.
    assert.deepEqual(mode, revenueWhere(env));
  }
});

test("an order becomes paid once, when its money arrives", async () => {
  const { becomesPaid } = await import("../lib/checkout-rules.ts");
  assert.equal(becomesPaid("create", "paid"), true);
  assert.equal(becomesPaid("confirm", "paid"), true);
  for (const [step, outcome] of [
    ["create", "pending"],
    ["create", "failed"],
    ["fail", "failed"],
    ["none", "paid"],
    ["none", "pending"],
    ["none", "failed"],
  ])
    assert.equal(becomesPaid(step, outcome), false, `${step} ${outcome}`);
});

test("a checkout without anything to pay counts as paid", async () => {
  const { checkoutOutcome } = await load();
  const free = "no_payment_required";
  assert.equal(checkoutOutcome(completed, free, 0), "paid");
  assert.equal(checkoutOutcome(completed, free, 300), null);
  assert.equal(checkoutOutcome(succeeded, free, 0), null);
});
