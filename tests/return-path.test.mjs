import test from "node:test";
import assert from "node:assert/strict";

// `?next=` comes from the address bar. It must never lead off the shop.
const load = () => import("../lib/return-path.ts");

test("internal paths are kept", async () => {
  const { safeReturnPath } = await load();
  for (const path of [
    "/cart",
    "/",
    "/account/settings",
    "/product/aurora",
    "/category/nature?sort=new#top",
    "/apis",
  ])
    assert.equal(safeReturnPath(path), path);
});

test("anything that is not one internal path falls back", async () => {
  const { safeReturnPath } = await load();
  for (const value of [
    undefined,
    null,
    "",
    ["/cart", "/cart"],
    "cart",
    "https://evil.example",
    "http:/evil.example",
    "javascript:alert(1)",
    "//evil.example",
    "///evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "/cart\\..",
    `/${"a".repeat(600)}`,
  ])
    assert.equal(safeReturnPath(value), "/account", JSON.stringify(value));
});

test("encoded variants fall back", async () => {
  const { safeReturnPath } = await load();
  for (const value of [
    "%2F%2Fevil.example",
    "/%2Fevil.example",
    "/%2F%2Fevil.example",
    "/%5Cevil.example",
    "/%255Cevil.example",
    "/%252Fevil.example",
    "/%09/evil.example",
    "/cart%00",
    "/cart%0d%0aSet-Cookie:x",
    "/cart%",
    "/%61pi/auth/sign-out",
  ])
    assert.equal(safeReturnPath(value), "/account", value);
});

test("control characters, spaces and non-ASCII fall back", async () => {
  const { safeReturnPath } = await load();
  for (const value of [
    "/\t/evil.example",
    "/\n/evil.example",
    "/cart\r",
    "/cart\u0000",
    "/ /evil.example",
    " /cart",
    "/\uff0fevil.example",
  ])
    assert.equal(safeReturnPath(value), "/account", JSON.stringify(value));
});

test("API, sign-in and dot segments fall back", async () => {
  const { safeReturnPath } = await load();
  for (const value of [
    "/api",
    "/api/auth/sign-out",
    "/API/cart",
    "/sign-in",
    "/sign-in?next=/cart",
    "/sign-in/",
    "/two-factor?next=/admin",
    "/cart/../api/cart",
    "/cart/%2e%2e/api/cart",
    "/./sign-in",
    "/cart//evil.example",
    // An encoded "?" or "#" must not hide the dot segments behind it.
    "/a%3F/%2e%2e/api/cart",
    "/a%23/%2E%2E/api/cart",
    "/a%3F/.%2e/sign-in",
  ])
    assert.equal(safeReturnPath(value), "/account", value);
});
