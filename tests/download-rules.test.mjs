import test from "node:test";
import assert from "node:assert/strict";

// The rules of the shop's own download route.
const load = () => import("../lib/download-rules.ts");

const secret = "test-secret";
const id = "cmexample0000linkid000001";
const now = new Date("2026-12-22T12:00:00Z");
const link = (changes = {}) => ({
  expiresAt: new Date("2026-12-23T12:00:00Z"),
  revokedAt: null,
  useCount: 0,
  ...changes,
});
const order = (status = "PAID", stripeSessionId = "cs_test_1") => ({
  status,
  stripeSessionId,
});
const testEnv = { STRIPE_SECRET_KEY: "sk_test_x" };
const liveEnv = { STRIPE_SECRET_KEY: "sk_live_x", STRIPE_LIVE_MODE: "true" };

test("a download token names its link and cannot be guessed from the id", async () => {
  const { downloadToken, linkIdFromToken } = await load();
  const token = downloadToken(id, secret);
  assert.match(token, /^[A-Za-z0-9]+\.[A-Za-z0-9_-]{43}$/);
  assert.equal(linkIdFromToken(token, secret), id);
  assert.notEqual(downloadToken(id, "another-secret"), token);
});

test("changed, shortened and foreign tokens are rejected", async () => {
  const { downloadToken, linkIdFromToken } = await load();
  const token = downloadToken(id, secret);
  const mac = token.split(".")[1];
  // The last character of base64url has unused bits: it must not be ignored.
  const last = token.at(-1);
  const sibling = String.fromCharCode(last.charCodeAt(0) + 1);
  for (const bad of [
    id,
    `${id}.`,
    `.${mac}`,
    `${id}x.${mac}`,
    `${token}=`,
    `${token}.x`,
    token.slice(0, -1),
    token.slice(0, -1) + sibling,
    token.slice(0, -1) + (last === "A" ? "B" : "A"),
    downloadToken(id, "another-secret"),
    "x".repeat(5000),
    "",
  ])
    assert.equal(linkIdFromToken(bad, secret), null, bad.slice(0, 80));
});

test("the address of a link is the same every time it is built", async () => {
  const { downloadUrl, downloadToken } = await load();
  const url = downloadUrl("https://shop.example/path", id, secret);
  assert.equal(url, `https://shop.example/download/${downloadToken(id, secret)}`);
  assert.equal(downloadUrl("https://shop.example/path", id, secret), url);
});

test("a link works while order, expiry and limit allow it", async () => {
  const { refusalOf, maxDownloadsPerLink } = await load();
  assert.ok(maxDownloadsPerLink >= 20, "generous for resumed 4K downloads");
  assert.equal(refusalOf(link(), order(), now, testEnv), null);
  assert.equal(refusalOf(link(), order("PARTIALLY_REFUNDED"), now, testEnv), null);
  assert.equal(
    refusalOf(link({ useCount: maxDownloadsPerLink - 1 }), order(), now, testEnv),
    null,
  );
  assert.equal(
    refusalOf(link({ useCount: maxDownloadsPerLink }), order(), now, testEnv),
    "limit",
  );
  assert.equal(refusalOf(link({ expiresAt: now }), order(), now, testEnv), "expired");
  assert.equal(refusalOf(link({ revokedAt: now }), order(), now, testEnv), "revoked");
});

test("refund, dispute and a test order in a live shop end access", async () => {
  const { refusalOf } = await load();
  for (const status of ["PENDING", "REFUNDED", "DISPUTED"])
    assert.equal(refusalOf(link(), order(status), now, testEnv), "forbidden");
  assert.equal(refusalOf(link(), order(), now, liveEnv), "forbidden");
  assert.equal(refusalOf(link(), order("PAID", "cs_live_1"), now, liveEnv), null);
});

// Only an expiry may be named to the visitor, so it must not hide the others.
test("an expired link of a blocked order is not reported as expired", async () => {
  const { refusalOf } = await load();
  const old = { expiresAt: new Date("2026-12-01T00:00:00Z") };
  assert.equal(refusalOf(link(old), order("REFUNDED"), now, testEnv), "forbidden");
  assert.equal(
    refusalOf(link({ ...old, revokedAt: now }), order(), now, testEnv),
    "revoked",
  );
});

test("prefetches and previews are recognised", async () => {
  const { isSpeculative } = await load();
  for (const [name, value] of [
    ["sec-purpose", "prefetch"],
    ["sec-purpose", "prefetch;prerender"],
    ["purpose", "prefetch"],
    ["x-purpose", "preview"],
    ["x-moz", "prefetch"],
    ["next-router-prefetch", "1"],
  ])
    assert.equal(isSpeculative(new Headers({ [name]: value })), true, `${name}: ${value}`);
  assert.equal(isSpeculative(new Headers()), false);
  assert.equal(
    isSpeculative(new Headers({ "user-agent": "Mozilla/5.0", range: "bytes=100-" })),
    false,
  );
});

test("an IP address is only kept as a keyed hash", async () => {
  const { ipHash } = await load();
  const hash = ipHash("203.0.113.7", secret);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(ipHash("203.0.113.7", secret), hash);
  assert.notEqual(ipHash("203.0.113.7", "another-secret"), hash);
  assert.notEqual(ipHash("203.0.113.8", secret), hash);
  assert.equal(ipHash(null, secret), null);
});

test("download records are kept for 180 days", async () => {
  const { eventCutoff, eventRetentionDays } = await load();
  assert.equal(eventRetentionDays, 180);
  assert.equal(eventCutoff(now).toISOString(), "2026-06-25T12:00:00.000Z");
});

test("the admin sees every file of an order with its downloads", async () => {
  const { downloadRows } = await load();
  const lastAt = new Date("2026-12-22T10:00:00Z");
  const expiresAt = new Date("2026-12-29T10:00:00Z");
  assert.deepEqual(
    downloadRows({
      linked: ["b/2.mp4", "a/1.png", "b/2.mp4"],
      counts: [
        { file: "b/2.mp4", count: 3, lastAt },
        { file: "c/gone.png", count: 1, lastAt },
      ],
      active: [{ file: "a/1.png", url: "https://shop.example/download/x", expiresAt }],
    }),
    [
      { file: "a/1.png", count: 0, lastAt: null, url: "https://shop.example/download/x", expiresAt },
      { file: "b/2.mp4", count: 3, lastAt, url: null, expiresAt: null },
      { file: "c/gone.png", count: 1, lastAt, url: null, expiresAt: null },
    ],
  );
});

test("no IP hash is kept for an anonymized customer", { todo: true }, async () => {
  const { eventIpHash, ipHash } = await load();
  assert.equal(
    eventIpHash("203.0.113.7", "buyer@example.com", secret),
    ipHash("203.0.113.7", secret),
  );
  for (const email of ["deleted-c@anonymized.invalid", "Deleted-C@Anonymized.Invalid"])
    assert.equal(eventIpHash("203.0.113.7", email, secret), null);
  assert.equal(eventIpHash(null, "buyer@example.com", secret), null);
});

// The id is the primary key, so the database drops the repeats by itself.
test("a refusal is recorded once per link, result and hour", { todo: true }, async () => {
  const { refusalEventId } = await load();
  const at = (time) => new Date(`2026-12-22T${time}Z`);
  const first = refusalEventId(id, "revoked", at("12:00:00.000"));
  assert.equal(refusalEventId(id, "revoked", at("12:59:59.999")), first);
  assert.notEqual(refusalEventId(id, "revoked", at("13:00:00.000")), first);
  assert.notEqual(refusalEventId(id, "limit", at("12:00:00.000")), first);
  assert.notEqual(refusalEventId(`${id}x`, "revoked", at("12:00:00.000")), first);
  assert.notEqual(
    refusalEventId(id, "revoked", new Date("2026-12-23T12:00:00Z")),
    first,
  );
});

test("every redirect gets its own record", { todo: true }, async () => {
  const { refusalEventId } = await load();
  assert.equal(refusalEventId(id, "redirected", now), undefined);
});
