import test from "node:test";
import assert from "node:assert/strict";

const rules = () => import("../lib/discount-code-rules.ts");
const todo = { todo: true };
const now = new Date("2026-12-24T12:00:00Z");
const seconds = (iso) => Date.parse(iso) / 1000;

const coupon = (changes = {}, metadata = {}) => ({
  id: "first-order-WELCOME50",
  valid: true,
  percent_off: 50,
  amount_off: null,
  max_redemptions: null,
  times_redeemed: 0,
  redeem_by: null,
  metadata: { kind: "first_order", code: "WELCOME50", ...metadata },
  ...changes,
});

test("a first-order code is a coupon, not a promotion code", todo, async () => {
  const { firstOrderId, isFirstOrderCoupon, codeIdPattern } = await rules();
  assert.equal(firstOrderId("WELCOME50"), "first-order-WELCOME50");
  assert.equal(isFirstOrderCoupon(coupon()), true);
  assert.equal(isFirstOrderCoupon(coupon({ metadata: {} })), false);
  assert.equal(isFirstOrderCoupon(coupon({ metadata: null })), false);
  for (const id of ["promo_abc1", "first-order-WELCOME-50"])
    assert.match(id, codeIdPattern);
  for (const id of ["co_1", "first-order-ab", "first-order-a/b", "WELCOME50"])
    assert.doesNotMatch(id, codeIdPattern);
});

test("its status follows the coupon and the shop's switch", todo, async () => {
  const { couponToDiscountCode } = await rules();
  const status = (...args) => {
    const code = couponToDiscountCode(coupon(...args), now);
    return [code.status, code.canActivate, code.canDeactivate, code.usable];
  };
  assert.deepEqual(status(), ["active", false, true, true]);
  assert.deepEqual(status({}, { active: "false" }), ["off", true, false, false]);
  assert.deepEqual(
    status({ redeem_by: seconds("2026-12-24T11:00:00Z"), valid: false }),
    ["expired", false, false, false],
  );
  assert.deepEqual(
    status({ max_redemptions: 3, times_redeemed: 3, valid: false }),
    ["used_up", false, false, false],
  );
  assert.deepEqual(status({ valid: false }), ["off", false, false, false]);
  assert.deepEqual(
    couponToDiscountCode(coupon(), now),
    {
      id: "first-order-WELCOME50",
      code: "WELCOME50",
      discount: "50% off",
      firstOrder: "shop",
      timesRedeemed: 0,
      maxRedemptions: null,
      expiresAt: null,
      status: "active",
      canActivate: false,
      canDeactivate: true,
      usable: true,
    },
  );
});

test("the discount is rounded so that Stripe never charges more", todo, async () => {
  const { priceWithCode } = await rules();
  assert.deepEqual(priceWithCode([450], 50), { discount: 225, total: 225, tooSmall: false });
  // Each price on its own: no way of rounding gives less than this.
  assert.deepEqual(priceWithCode([333, 333], 50), { discount: 332, total: 334, tooSmall: false });
  assert.deepEqual(priceWithCode([450, 450], 100), { discount: 900, total: 0, tooSmall: false });
  assert.equal(priceWithCode([300], 90).tooSmall, true);
  assert.equal(priceWithCode([500], 90).tooSmall, false);
});

test("every paid or waiting order counts as an earlier one", todo, async () => {
  const { earlierOrderWhere } = await import("../lib/order-status.ts");
  const who = [
    { userId: "u1" },
    { email: { in: ["a@example.test"], mode: "insensitive" } },
  ];
  const notFailed = { NOT: { status: "PENDING", paymentFailedAt: { not: null } } };
  assert.deepEqual(earlierOrderWhere("u1", "a@example.test", {}), {
    AND: [{ OR: who }, notFailed, {}],
  });
  assert.deepEqual(
    earlierOrderWhere("u1", "a@example.test", { STRIPE_SECRET_KEY: "sk_live_x" }),
    {
      AND: [
        { OR: who },
        notFailed,
        { NOT: { stripeSessionId: { startsWith: "cs\\_test\\_" } } },
      ],
    },
  );
});

test("open sessions of one customer are sorted out", todo, async () => {
  const { openSessions } = await rules();
  const session = (id, status, metadata) => ({ id, status, metadata });
  const mine = { source: "shop", user_id: "u1" };
  const code = { ...mine, discount_code: "WELCOME50" };
  assert.deepEqual(
    openSessions(
      [
        session("a", "open", code),
        session("b", "open", mine),
        session("c", "expired", code),
        session("d", "open", { ...code, user_id: "u2" }),
        session("e", "open", { ...code, source: "other" }),
      ],
      "u1",
      "shop",
    ),
    { ordered: false, expire: ["a"] },
  );
  // Paid a moment ago: the webhook may not have stored the order yet.
  assert.equal(
    openSessions([session("a", "complete", mine)], "u1", "shop").ordered,
    true,
  );
});
