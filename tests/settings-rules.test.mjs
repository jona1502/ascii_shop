import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/settings-rules.ts");

test("defaults keep the shop open", { todo: true }, async () => {
  const { defaultSettings, checkoutOpen } = await load();
  assert.deepEqual(defaultSettings, {
    maintenanceMode: false,
    maintenanceMessage: "",
    checkoutEnabled: true,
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
  });
});

test("parseSettings drops over-long messages", { todo: true }, async () => {
  const { parseSettings } = await load();
  const parsed = parseSettings([
    { key: "maintenanceMessage", value: "x".repeat(281) },
  ]);
  assert.equal(parsed.maintenanceMessage, "");
});

test("checkout is closed by maintenance mode or the checkout switch", { todo: true }, async () => {
  const { checkoutOpen, defaultSettings } = await load();
  assert.equal(checkoutOpen({ ...defaultSettings, maintenanceMode: true }), false);
  assert.equal(checkoutOpen({ ...defaultSettings, checkoutEnabled: false }), false);
});

test("bannerText only shows for maintenance mode", { todo: true }, async () => {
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

test("validateSettingsInput accepts a partial valid update", { todo: true }, async () => {
  const { validateSettingsInput } = await load();
  assert.deepEqual(
    validateSettingsInput({ maintenanceMode: true, maintenanceMessage: "  Hi  " }),
    { ok: true, value: { maintenanceMode: true, maintenanceMessage: "Hi" } },
  );
});

test("validateSettingsInput rejects bad types, long text, unknown keys and empty input", { todo: true }, async () => {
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
