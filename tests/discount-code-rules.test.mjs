import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/discount-code-rules.ts");

const now = new Date("2026-12-24T12:00:00Z");
const seconds = (iso) => Date.parse(iso) / 1000;
const input = (changes = {}) => ({
  code: "welcome50",
  percent: 50,
  expiresOn: "",
  maxRedemptions: "",
  firstOrderOnly: false,
  requestId: "0b6f2c1e-6a53-4c59-9d0e-3a2f1f6f9c11",
  ...changes,
});

test("a new code is normalized", async () => {
  const { validateCodeInput } = await load();
  assert.deepEqual(validateCodeInput(input({ code: "  Welcome-50 " }), now), {
    ok: true,
    value: {
      code: "WELCOME-50",
      percent: 50,
      expiresAt: null,
      maxRedemptions: null,
      firstOrderOnly: false,
      requestId: "0b6f2c1e-6a53-4c59-9d0e-3a2f1f6f9c11",
    },
  });
});

test("expiry is the end of the chosen day in Berlin", async () => {
  const { validateCodeInput } = await load();
  const result = validateCodeInput(
    input({ expiresOn: "2026-12-31", maxRedemptions: "20", firstOrderOnly: true }),
    now,
  );
  assert.equal(result.value.expiresAt, seconds("2026-12-31T22:59:59Z"));
  assert.equal(result.value.maxRedemptions, 20);
  assert.equal(result.value.firstOrderOnly, true);
  // Today still counts.
  assert.equal(validateCodeInput(input({ expiresOn: "2026-12-24" }), now).ok, true);
});

test("bad input names the field", async () => {
  const { validateCodeInput } = await load();
  const cases = [
    ["code", { code: "ab" }],
    ["code", { code: "A".repeat(31) }],
    ["code", { code: "HALF OFF" }],
    ["code", { code: "HALF_OFF" }],
    ["code", { code: 5 }],
    ["percent", { percent: 0 }],
    ["percent", { percent: 101 }],
    ["percent", { percent: 12.5 }],
    ["percent", { percent: "" }],
    ["expiresOn", { expiresOn: "2026-12-23" }],
    ["expiresOn", { expiresOn: "2026-02-30" }],
    ["expiresOn", { expiresOn: "2040-01-01" }],
    ["maxRedemptions", { maxRedemptions: 0 }],
    ["maxRedemptions", { maxRedemptions: 1.5 }],
    ["maxRedemptions", { maxRedemptions: "many" }],
    ["firstOrderOnly", { firstOrderOnly: "yes" }],
    ["requestId", { requestId: "short" }],
  ];
  for (const [field, changes] of cases) {
    const result = validateCodeInput(input(changes), now);
    assert.equal(result.ok, false, JSON.stringify(changes));
    assert.ok(result.fields[field], JSON.stringify(changes));
    assert.equal(typeof result.error, "string");
  }
});

const promotionCode = (changes = {}, coupon = {}) => ({
  id: "promo_1",
  code: "WELCOME50",
  active: true,
  expires_at: null,
  max_redemptions: null,
  times_redeemed: 0,
  customer: null,
  restrictions: { first_time_transaction: false },
  promotion: {
    type: "coupon",
    coupon: {
      valid: true,
      percent_off: 50,
      amount_off: null,
      currency: null,
      max_redemptions: null,
      times_redeemed: 0,
      redeem_by: null,
      ...coupon,
    },
  },
  ...changes,
});

test("the status of a code follows Stripe's fields", async () => {
  const { toDiscountCode } = await load();
  const status = (...args) => {
    const { status, canActivate, canDeactivate, usable } = toDiscountCode(
      promotionCode(...args),
      now,
    );
    return [status, canActivate, canDeactivate, usable];
  };
  assert.deepEqual(status(), ["active", false, true, true]);
  assert.deepEqual(status({ active: false }), ["off", true, false, false]);
  const past = seconds("2026-12-24T11:00:00Z");
  assert.deepEqual(status({ expires_at: past, active: false }), ["expired", false, false, false]);
  assert.deepEqual(status({}, { redeem_by: past }), ["expired", false, false, false]);
  assert.deepEqual(
    status({ max_redemptions: 2, times_redeemed: 2 }),
    ["used_up", false, false, false],
  );
  assert.deepEqual(
    status({ active: false }, { max_redemptions: 1, times_redeemed: 1, valid: false }),
    ["used_up", false, false, false],
  );
  // A deleted coupon: off for good.
  assert.deepEqual(status({ active: false }, { valid: false }), ["off", false, false, false]);
  // Only for one customer: active, but not something to advertise.
  assert.deepEqual(status({ customer: "cus_1" }), ["active", false, true, false]);
});

test("first-order codes of the dashboard are not enforced", { todo: true }, async () => {
  const { toDiscountCode } = await load();
  assert.equal(toDiscountCode(promotionCode(), now).firstOrder, null);
  assert.equal(
    toDiscountCode(
      promotionCode({ restrictions: { first_time_transaction: true } }),
      now,
    ).firstOrder,
    "stripe",
  );
});

test("the list shows percent and amount discounts", async () => {
  const { toDiscountCode } = await load();
  assert.equal(toDiscountCode(promotionCode(), now).discount, "50% off");
  assert.equal(
    toDiscountCode(
      promotionCode({}, { percent_off: null, amount_off: 500, currency: "eur" }),
      now,
    ).discount,
    "€5.00 off",
  );
  assert.equal(
    toDiscountCode(
      promotionCode({ promotion: { type: "coupon", coupon: null } }),
      now,
    ).discount,
    "Unknown",
  );
});

test("the banner needs every condition", async () => {
  const { shopBanner } = await load();
  const { defaultSettings } = await import("../lib/settings-rules.ts");
  const on = {
    ...defaultSettings,
    promotionCodes: true,
    promoBanner: true,
    promoText: "50% off with WELCOME50",
    promoCode: "promo_1",
  };
  assert.equal(shopBanner(on, true), "50% off with WELCOME50");
  assert.equal(shopBanner(on, false), null);
  for (const changes of [
    { promoBanner: false },
    { promoText: "  " },
    { promoCode: "" },
    { promotionCodes: false },
    { checkoutEnabled: false },
    { maintenanceMode: true },
  ])
    assert.equal(shopBanner({ ...on, ...changes }, true), null, JSON.stringify(changes));
});
