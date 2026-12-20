import test from "node:test";
import assert from "node:assert/strict";

test("origin matches BETTER_AUTH_URL exactly", { todo: true }, async () => {
  const { isSameOrigin } = await import("../lib/origin.ts");
  const shop = "https://shop.example";
  assert.equal(isSameOrigin("https://shop.example", shop, "http://x/y"), true);
  assert.equal(isSameOrigin("https://shop.example", shop + "/path", "http://x/y"), true);
  assert.equal(isSameOrigin("https://evil.example", shop, "http://x/y"), false);
  assert.equal(isSameOrigin("https://shop.example.evil.test", shop, "http://x"), false);
  assert.equal(isSameOrigin("http://shop.example", shop, "http://x"), false);
  assert.equal(isSameOrigin("https://shop.example:8443", shop, "http://x"), false);
});

test("origin falls back to the request URL without BETTER_AUTH_URL", { todo: true }, async () => {
  const { isSameOrigin } = await import("../lib/origin.ts");
  assert.equal(
    isSameOrigin("http://localhost:3000", undefined, "http://localhost:3000/api/x"),
    true,
  );
  assert.equal(
    isSameOrigin("http://localhost:3001", undefined, "http://localhost:3000/api/x"),
    false,
  );
});

test("a missing Origin header is rejected", { todo: true }, async () => {
  const { isSameOrigin } = await import("../lib/origin.ts");
  assert.equal(isSameOrigin(null, "https://shop.example", "http://x"), false);
  assert.equal(isSameOrigin(null, undefined, "http://localhost:3000/x"), false);
});

test("parseJsonObject accepts objects and an empty body", { todo: true }, async () => {
  const { parseJsonObject } = await import("../lib/admin-request.ts");
  assert.deepEqual(parseJsonObject('{"a":1}'), { a: 1 });
  assert.deepEqual(parseJsonObject(""), {});
  assert.deepEqual(parseJsonObject("  \n"), {});
});

test("parseJsonObject rejects everything that is not a plain object", { todo: true }, async () => {
  const { parseJsonObject } = await import("../lib/admin-request.ts");
  for (const text of ["[]", "null", "1", '"x"', "true", "{", "not json"]) {
    assert.equal(parseJsonObject(text), null, text);
  }
});

const forwarded = (value) => new Headers(value ? { "x-forwarded-for": value } : {});

test("clientIp takes the last forwarded address, the one the nearest proxy appended", { todo: true }, async () => {
  const { clientIp } = await import("../lib/admin-request.ts");
  assert.equal(clientIp(forwarded("203.0.113.9, 10.0.0.1")), "10.0.0.1");
  assert.equal(clientIp(forwarded("203.0.113.9")), "203.0.113.9");
  assert.equal(clientIp(forwarded("2001:db8::1")), "2001:db8::1");
});

test("clientIp ignores spoofed leading entries", { todo: true }, async () => {
  const { clientIp } = await import("../lib/admin-request.ts");
  assert.equal(clientIp(forwarded("1.2.3.4, 5.6.7.8, 203.0.113.9")), "203.0.113.9");
  assert.equal(clientIp(forwarded("<script>, 203.0.113.9")), "203.0.113.9");
});

test("clientIp prefers cf-connecting-ip over X-Forwarded-For", { todo: true }, async () => {
  const { clientIp } = await import("../lib/admin-request.ts");
  const headers = new Headers({
    "cf-connecting-ip": "198.51.100.7",
    "x-forwarded-for": "203.0.113.9, 10.0.0.1",
  });
  assert.equal(clientIp(headers), "198.51.100.7");
});

test("clientIp falls back to X-Forwarded-For when cf-connecting-ip is invalid", { todo: true }, async () => {
  const { clientIp } = await import("../lib/admin-request.ts");
  const headers = new Headers({
    "cf-connecting-ip": "<script>",
    "x-forwarded-for": "203.0.113.9",
  });
  assert.equal(clientIp(headers), "203.0.113.9");
});

test("clientIp returns null for missing or junk headers", { todo: true }, async () => {
  const { clientIp } = await import("../lib/admin-request.ts");
  assert.equal(clientIp(forwarded("")), null);
  assert.equal(clientIp(forwarded("<script>")), null);
  assert.equal(clientIp(forwarded("a".repeat(100))), null);
});
