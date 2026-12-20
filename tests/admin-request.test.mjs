import test from "node:test";
import assert from "node:assert/strict";
import { isSameOrigin } from "../lib/origin.ts";
import { clientIp, parseJsonObject } from "../lib/admin-request.ts";

test("origin matches BETTER_AUTH_URL exactly", () => {
  const shop = "https://shop.example";
  assert.equal(isSameOrigin("https://shop.example", shop, "http://x/y"), true);
  assert.equal(isSameOrigin("https://shop.example", shop + "/path", "http://x/y"), true);
  assert.equal(isSameOrigin("https://evil.example", shop, "http://x/y"), false);
  assert.equal(isSameOrigin("https://shop.example.evil.test", shop, "http://x"), false);
  assert.equal(isSameOrigin("http://shop.example", shop, "http://x"), false);
  assert.equal(isSameOrigin("https://shop.example:8443", shop, "http://x"), false);
});

test("origin falls back to the request URL without BETTER_AUTH_URL", () => {
  assert.equal(
    isSameOrigin("http://localhost:3000", undefined, "http://localhost:3000/api/x"),
    true,
  );
  assert.equal(
    isSameOrigin("http://localhost:3001", undefined, "http://localhost:3000/api/x"),
    false,
  );
});

test("a missing Origin header is rejected", () => {
  assert.equal(isSameOrigin(null, "https://shop.example", "http://x"), false);
  assert.equal(isSameOrigin(null, undefined, "http://localhost:3000/x"), false);
});

test("parseJsonObject accepts objects and an empty body", () => {
  assert.deepEqual(parseJsonObject('{"a":1}'), { a: 1 });
  assert.deepEqual(parseJsonObject(""), {});
  assert.deepEqual(parseJsonObject("  \n"), {});
});

test("parseJsonObject rejects everything that is not a plain object", () => {
  for (const text of ["[]", "null", "1", '"x"', "true", "{", "not json"]) {
    assert.equal(parseJsonObject(text), null, text);
  }
});

const forwarded = (value) => new Headers(value ? { "x-forwarded-for": value } : {});

test("clientIp takes the last forwarded address, the one the nearest proxy appended", () => {
  assert.equal(clientIp(forwarded("203.0.113.9, 10.0.0.1")), "10.0.0.1");
  assert.equal(clientIp(forwarded("203.0.113.9")), "203.0.113.9");
  assert.equal(clientIp(forwarded("2001:db8::1")), "2001:db8::1");
});

test("clientIp ignores spoofed leading entries", () => {
  assert.equal(clientIp(forwarded("1.2.3.4, 5.6.7.8, 203.0.113.9")), "203.0.113.9");
  assert.equal(clientIp(forwarded("<script>, 203.0.113.9")), "203.0.113.9");
});

test("clientIp prefers cf-connecting-ip over X-Forwarded-For", () => {
  const headers = new Headers({
    "cf-connecting-ip": "198.51.100.7",
    "x-forwarded-for": "203.0.113.9, 10.0.0.1",
  });
  assert.equal(clientIp(headers), "198.51.100.7");
});

test("clientIp falls back to X-Forwarded-For when cf-connecting-ip is invalid", () => {
  const headers = new Headers({
    "cf-connecting-ip": "<script>",
    "x-forwarded-for": "203.0.113.9",
  });
  assert.equal(clientIp(headers), "203.0.113.9");
});

test("clientIp returns null for missing or junk headers", () => {
  assert.equal(clientIp(forwarded("")), null);
  assert.equal(clientIp(forwarded("<script>")), null);
  assert.equal(clientIp(forwarded("a".repeat(100))), null);
});
