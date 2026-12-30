import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/settings-rules.ts");

test("defaults keep the shop open", { todo: true }, async () => {
  const { defaultSettings, checkoutOpen } = await load();
  assert.deepEqual(defaultSettings, {
    maintenanceMode: false,
    maintenanceMessage: "",
    checkoutEnabled: true,
    newOrderMail: false,
    withdrawalFunction: false,
    campaignPurchases: false,
    quantityDiscounts: [],
    promotionCodes: false,
    promoBanner: false,
    promoText: "",
    promoCode: "",
    customOrders: false,
    customOrderLimit: 5,
  });
  assert.equal(checkoutOpen(defaultSettings), true);
});

test("parseSettings reads rows and falls back per key", { todo: true }, async () => {
  const { parseSettings, defaultSettings } = await load();
  assert.deepEqual(parseSettings([]), defaultSettings);
  const parsed = parseSettings([
    { key: "maintenanceMode", value: true },
    { key: "maintenanceMessage", value: "Back soon" },
    { key: "checkoutEnabled", value: "nope" },
    { key: "unknown", value: 1 },
  ]);
  assert.deepEqual(parsed, {
    maintenanceMode: true,
    maintenanceMessage: "Back soon",
    checkoutEnabled: true,
    newOrderMail: false,
    withdrawalFunction: false,
    campaignPurchases: false,
    quantityDiscounts: [],
    promotionCodes: false,
    promoBanner: false,
    promoText: "",
    promoCode: "",
    customOrders: false,
    customOrderLimit: 5,
  });
});

test("parseSettings drops over-long messages", async () => {
  const { parseSettings } = await load();
  const parsed = parseSettings([
    { key: "maintenanceMessage", value: "x".repeat(281) },
  ]);
  assert.equal(parsed.maintenanceMessage, "");
});

test("checkout is closed by maintenance mode or the checkout switch", async () => {
  const { checkoutOpen, defaultSettings } = await load();
  assert.equal(checkoutOpen({ ...defaultSettings, maintenanceMode: true }), false);
  assert.equal(checkoutOpen({ ...defaultSettings, checkoutEnabled: false }), false);
});

test("bannerText only shows for maintenance mode", async () => {
  const { bannerText, defaultSettings } = await load();
  assert.equal(bannerText(defaultSettings), null);
  assert.equal(
    bannerText({ ...defaultSettings, maintenanceMessage: "hi" }),
    null,
  );
  assert.equal(
    bannerText({ ...defaultSettings, maintenanceMode: true, maintenanceMessage: " Back soon " }),
    "Back soon",
  );
  assert.match(
    bannerText({ ...defaultSettings, maintenanceMode: true }),
    /maintenance/i,
  );
});

test("validateSettingsInput accepts a partial valid update", async () => {
  const { validateSettingsInput } = await load();
  assert.deepEqual(
    validateSettingsInput({ maintenanceMode: true, maintenanceMessage: "  Hi  " }),
    { ok: true, value: { maintenanceMode: true, maintenanceMessage: "Hi" } },
  );
});

test("validateSettingsInput rejects bad types, long text, unknown keys and empty input", async () => {
  const { validateSettingsInput } = await load();
  for (const body of [
    {},
    { maintenanceMode: "yes" },
    { checkoutEnabled: 1 },
    { maintenanceMessage: 5 },
    { maintenanceMessage: "x".repeat(281) },
    { other: true },
  ]) {
    assert.equal(validateSettingsInput(body).ok, false, JSON.stringify(body));
  }
  assert.equal(
    validateSettingsInput({ maintenanceMessage: "x".repeat(280) }).ok,
    true,
  );
});

test("the new order mail is a setting that starts off", async () => {
  const { defaultSettings, parseSettings, validateSettingsInput } = await load();
  assert.equal(defaultSettings.newOrderMail, false);
  assert.equal(parseSettings([{ key: "newOrderMail", value: true }]).newOrderMail, true);
  assert.deepEqual(validateSettingsInput({ newOrderMail: true }), {
    ok: true,
    value: { newOrderMail: true },
  });
});

test("counting purchases per campaign is off until switched on", async () => {
  const { defaultSettings, validateSettingsInput } = await load();
  assert.equal(defaultSettings.campaignPurchases, false);
  assert.deepEqual(validateSettingsInput({ campaignPurchases: true }), {
    ok: true,
    value: { campaignPurchases: true },
  });
});

test("discounts are off by default and validated", async () => {
  const { parseSettings, validateSettingsInput } = await load();
  const steps = [{ quantity: 3, percent: 15 }];
  assert.deepEqual(
    parseSettings([{ key: "quantityDiscounts", value: steps }])
      .quantityDiscounts,
    steps,
  );
  assert.deepEqual(
    parseSettings([{ key: "quantityDiscounts", value: [{ quantity: 0 }] }])
      .quantityDiscounts,
    [],
  );
  assert.deepEqual(
    validateSettingsInput({
      quantityDiscounts: [{ quantity: 3, percent: 15, extra: "x" }],
    }),
    { ok: true, value: { quantityDiscounts: steps } },
  );
  assert.equal(validateSettingsInput({ quantityDiscounts: "3" }).ok, false);
  assert.equal(validateSettingsInput({ promotionCodes: "yes" }).ok, false);
});

test("the promo banner settings are validated", async () => {
  const { validateSettingsInput, MESSAGE_MAX } = await load();
  assert.deepEqual(
    validateSettingsInput({
      promoBanner: true,
      promoText: " 50% off with WELCOME50 ",
      promoCode: "promo_abc123",
    }),
    {
      ok: true,
      value: {
        promoBanner: true,
        promoText: "50% off with WELCOME50",
        promoCode: "promo_abc123",
      },
    },
  );
  assert.equal(validateSettingsInput({ promoCode: "" }).ok, true);
  for (const bad of [
    { promoBanner: "on" },
    { promoText: "x".repeat(MESSAGE_MAX + 1) },
    { promoCode: "WELCOME50" },
    { promoCode: "promo_../x" },
  ])
    assert.equal(validateSettingsInput(bad).ok, false, JSON.stringify(bad));
});

test("the banner can belong to a first-order code", async () => {
  const { validateSettingsInput } = await load();
  assert.equal(
    validateSettingsInput({ promoCode: "first-order-WELCOME50" }).ok,
    true,
  );
});

test("custom orders have a switch and a bounded limit", { todo: true }, async () => {
  const { parseSettings, validateSettingsInput, maxCustomOrderLimit } =
    await load();
  assert.equal(maxCustomOrderLimit, 100);
  assert.deepEqual(
    validateSettingsInput({ customOrders: true, customOrderLimit: 12 }),
    { ok: true, value: { customOrders: true, customOrderLimit: 12 } },
  );
  for (const bad of [0, 101, 2.5, -1, "5", null, NaN]) {
    const result = validateSettingsInput({ customOrderLimit: bad });
    assert.equal(result.ok, false, String(bad));
    assert.match(result.error, /1 to 100/);
    assert.equal(
      parseSettings([{ key: "customOrderLimit", value: bad }])
        .customOrderLimit,
      5,
    );
  }
  assert.equal(validateSettingsInput({ customOrders: "yes" }).ok, false);
});
