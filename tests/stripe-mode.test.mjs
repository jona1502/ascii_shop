import test from "node:test";
import assert from "node:assert/strict";

// Which Stripe mode the shop may run in, and what follows from it.
const load = () => import("../lib/stripe-mode.ts");

const testEnv = { STRIPE_SECRET_KEY: "sk_test_secretpart" };
const liveEnv = {
  STRIPE_SECRET_KEY: "sk_live_secretpart",
  STRIPE_LIVE_MODE: "true",
  NODE_ENV: "production",
  BETTER_AUTH_URL: "https://shop.example",
};

test("a test key without the switch works everywhere", { todo: true }, async () => {
  const { shopStripe } = await load();
  for (const NODE_ENV of [undefined, "development", "production"])
    for (const BETTER_AUTH_URL of [undefined, "http://localhost:3000", "https://shop.example"]) {
      for (const STRIPE_LIVE_MODE of [undefined, "", "false"]) {
        const shop = shopStripe({ ...testEnv, NODE_ENV, BETTER_AUTH_URL, STRIPE_LIVE_MODE });
        assert.equal(shop.mode, "test");
        assert.deepEqual(shop.problems, []);
      }
    }
  assert.equal(shopStripe({ STRIPE_SECRET_KEY: "rk_test_x" }).mode, "test");
});

test("a live key needs switch, production and a public https URL", { todo: true }, async () => {
  const { shopStripe } = await load();
  assert.equal(shopStripe(liveEnv).mode, "live");
  assert.equal(shopStripe({ ...liveEnv, STRIPE_SECRET_KEY: "rk_live_x" }).mode, "live");

  const refused = [
    { STRIPE_LIVE_MODE: undefined },
    { STRIPE_LIVE_MODE: "false" },
    { STRIPE_LIVE_MODE: "1" },
    { NODE_ENV: undefined },
    { NODE_ENV: "development" },
    { NODE_ENV: "test" },
    { BETTER_AUTH_URL: undefined },
    { BETTER_AUTH_URL: "" },
    { BETTER_AUTH_URL: "not a url" },
    { BETTER_AUTH_URL: "http://shop.example" },
    { BETTER_AUTH_URL: "https://localhost" },
    { BETTER_AUTH_URL: "https://localhost.:3000" },
    { BETTER_AUTH_URL: "https://shop.localhost" },
    { BETTER_AUTH_URL: "https://127.0.0.1:3000" },
    { BETTER_AUTH_URL: "https://127.1" },
    { BETTER_AUTH_URL: "https://0.0.0.0" },
    { BETTER_AUTH_URL: "https://[::1]:3000" },
  ];
  for (const change of refused) {
    const shop = shopStripe({ ...liveEnv, ...change });
    assert.equal(shop.mode, null, JSON.stringify(change));
    assert.ok(shop.problems.length, JSON.stringify(change));
  }
});

test("the switch with a test key is refused", { todo: true }, async () => {
  const { shopStripe } = await load();
  const shop = shopStripe({ ...liveEnv, ...testEnv });
  assert.equal(shop.mode, null);
  assert.match(shop.problems.join(" "), /test key/);
});

test("a misspelled switch is refused, not read as off", { todo: true }, async () => {
  const { shopStripe } = await load();
  for (const STRIPE_LIVE_MODE of ["TRUE", "yes", "1"])
    assert.equal(shopStripe({ ...testEnv, STRIPE_LIVE_MODE }).mode, null, STRIPE_LIVE_MODE);
});

test("a missing or malformed key is refused", { todo: true }, async () => {
  const { shopStripe } = await load();
  assert.equal(shopStripe({}).mode, null);
  assert.equal(shopStripe({ STRIPE_SECRET_KEY: "pk_live_x" }).mode, null);
});

test("problems and status never contain the key", { todo: true }, async () => {
  const { shopStripe, paymentStatus } = await load();
  const envs = [
    testEnv,
    liveEnv,
    { ...liveEnv, NODE_ENV: "development" },
    { ...liveEnv, ...testEnv },
    { STRIPE_SECRET_KEY: "garbage_secretpart" },
  ];
  for (const env of envs)
    assert.doesNotMatch(
      JSON.stringify([shopStripe(env), paymentStatus(env)]),
      /secretpart/,
    );
});

test("the health status names mode, switch and problems", { todo: true }, async () => {
  const { paymentStatus } = await load();
  const live = paymentStatus(liveEnv);
  assert.equal(live.status, "ok");
  assert.match(live.detail, /Live mode/);
  assert.match(live.detail, /STRIPE_LIVE_MODE is on/);
  const test_ = paymentStatus(testEnv);
  assert.equal(test_.status, "ok");
  assert.match(test_.detail, /Test mode/);
  assert.match(test_.detail, /STRIPE_LIVE_MODE is off/);
  const refused = paymentStatus({ ...liveEnv, STRIPE_LIVE_MODE: undefined });
  assert.equal(refused.status, "error");
  assert.match(refused.detail, /unavailable/);
});

test("webhook events are applied only when their mode matches the shop", { todo: true }, async () => {
  const { webhookAction } = await load();
  assert.equal(webhookAction(testEnv, false), "process");
  assert.equal(webhookAction(liveEnv, true), "process");
  // A test event never matters to a shop with a live key.
  assert.equal(webhookAction(liveEnv, false), "ignore");
  assert.equal(webhookAction({ ...liveEnv, STRIPE_LIVE_MODE: "false" }, false), "ignore");
});

test("a paid event is never dropped, only postponed", { todo: true }, async () => {
  const { webhookAction } = await load();
  assert.equal(webhookAction(testEnv, true), "retry");
  assert.equal(webhookAction({ ...liveEnv, STRIPE_LIVE_MODE: undefined }, true), "retry");
  assert.equal(webhookAction({ ...liveEnv, NODE_ENV: "development" }, true), "retry");
  assert.equal(webhookAction({ ...liveEnv, ...testEnv }, true), "retry");
  assert.equal(webhookAction({}, true), "retry");
  // Production with the switch on never hands out goods for test payments.
  assert.equal(webhookAction({ ...liveEnv, ...testEnv }, false), "retry");
});

test("the success page takes session ids of the key's mode", { todo: true }, async () => {
  const { isSuccessSessionId } = await load();
  assert.equal(isSuccessSessionId("cs_test_abc123", testEnv), true);
  assert.equal(isSuccessSessionId("cs_live_abc123", testEnv), false);
  assert.equal(isSuccessSessionId("cs_live_abc123", liveEnv), true);
  assert.equal(isSuccessSessionId("cs_test_abc123", liveEnv), false);
  assert.equal(isSuccessSessionId("cs_test_abc123", {}), true);
  assert.equal(isSuccessSessionId("cs_test_", testEnv), false);
  assert.equal(isSuccessSessionId("cs_test_a?b", testEnv), false);
  assert.equal(isSuccessSessionId(`cs_test_${"a".repeat(201)}`, testEnv), false);
  assert.equal(isSuccessSessionId(["cs_test_abc"], testEnv), false);
  assert.equal(isSuccessSessionId(undefined, testEnv), false);
});

test("test orders stop counting as revenue once the key is live", { todo: true }, async () => {
  const { revenueWhere, isTestSession } = await load();
  assert.equal(isTestSession("cs_test_1"), true);
  assert.equal(isTestSession("cs_live_1"), false);
  assert.deepEqual(revenueWhere(testEnv), {});
  assert.deepEqual(revenueWhere({}), {});
  // Underscores are LIKE wildcards and must be escaped.
  const excluded = { NOT: { stripeSessionId: { startsWith: "cs\\_test\\_" } } };
  assert.deepEqual(revenueWhere(liveEnv), excluded);
  // Closing the switch must not bring test orders back into the figures.
  assert.deepEqual(revenueWhere({ ...liveEnv, STRIPE_LIVE_MODE: "false" }), excluded);
});

test("an order of the other mode cannot be refunded", { todo: true }, async () => {
  const { otherModeBlocker } = await load();
  assert.equal(otherModeBlocker("cs_test_1", testEnv), null);
  assert.equal(otherModeBlocker("cs_live_1", liveEnv), null);
  assert.match(otherModeBlocker("cs_test_1", liveEnv), /test mode/);
  assert.match(otherModeBlocker("cs_live_1", testEnv), /live mode/);
});
