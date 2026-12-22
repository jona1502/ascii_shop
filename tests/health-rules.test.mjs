import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/health-rules.ts");

test("stripeKeyMode classifies keys without exposing them", async () => {
  const { stripeKeyMode } = await load();
  assert.equal(stripeKeyMode(undefined), "missing");
  assert.equal(stripeKeyMode(""), "missing");
  assert.equal(stripeKeyMode("sk_test_abc"), "test");
  assert.equal(stripeKeyMode("rk_test_abc"), "test");
  assert.equal(stripeKeyMode("sk_live_abc"), "live");
  assert.equal(stripeKeyMode("garbage"), "invalid");
});

test("runCheck returns ok with detail and elapsed time", async () => {
  const { runCheck } = await load();
  const result = await runCheck(async () => "fine", 200);
  assert.equal(result.status, "ok");
  assert.equal(result.detail, "fine");
  assert.equal(typeof result.ms, "number");
});

test("runCheck times out instead of hanging", async () => {
  const { runCheck } = await load();
  const result = await runCheck(() => new Promise(() => {}), 30);
  assert.equal(result.status, "error");
  assert.match(result.detail, /timed out/i);
});

test("runCheck reports errors without leaking their message", async () => {
  const { runCheck } = await load();
  const result = await runCheck(async () => {
    throw new Error("password=hunter2 refused");
  }, 200);
  assert.equal(result.status, "error");
  assert.doesNotMatch(result.detail, /hunter2/);
});

test("configuredVars lists only the names of missing variables", async () => {
  const { missingVars } = await load();
  assert.deepEqual(missingVars({ A: "x", B: "" }, ["A", "B", "C"]), ["B", "C"]);
});

test("the public health reply carries nothing but ok", { todo: true }, async () => {
  const { healthReply } = await load();
  assert.deepEqual(healthReply({ status: "ok", detail: "secret", ms: 3 }), {
    status: 200,
    body: { ok: true },
  });
  assert.deepEqual(healthReply({ status: "error", detail: "Check failed", ms: 3 }), {
    status: 503,
    body: { ok: false },
  });
});
