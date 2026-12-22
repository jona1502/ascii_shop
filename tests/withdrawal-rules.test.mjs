import test from "node:test";
import assert from "node:assert/strict";
import {
  checkDeclaration,
  matchState,
  orderKey,
  parseStatus,
  readValues,
  receiptTime,
  storeLimits,
  strangerMailLimits,
} from "../lib/withdrawal-rules.ts";
import { defaultSettings, parseSettings } from "../lib/settings-rules.ts";

const good = {
  name: "Ada Example",
  orderNumber: "cmorder0000000000000000001",
  email: "ada@example.test",
  items: "",
};
const errorsFor = (changes) => Object.keys(checkDeclaration({ ...good, ...changes }));

test("the switch is off by default", () => {
  assert.equal(defaultSettings.withdrawalFunction, false);
  assert.equal(
    parseSettings([{ key: "withdrawalFunction", value: "true" }])
      .withdrawalFunction,
    false,
  );
});

test("a declaration needs name, order number and email", () => {
  assert.deepEqual(errorsFor({}), []);
  assert.deepEqual(errorsFor({ items: "Cologne by Night" }), []);
  assert.deepEqual(errorsFor({ name: "", orderNumber: "", email: "" }), [
    "name",
    "orderNumber",
    "email",
  ]);
  for (const email of ["ada", "a@example.test,b@example.test", "<a@b.test>"])
    assert.deepEqual(errorsFor({ email }), ["email"], email);
  assert.deepEqual(errorsFor({ name: "x".repeat(101) }), ["name"]);
});

test("links and web addresses are refused in free text", () => {
  for (const text of [
    "Win at https://spam.example",
    "see www.spam",
    "visit spam.example now",
    "spam\u3002example",
    "spam\u200B.example",
    "mail me@spam",
  ]) {
    const values = readValues((field) =>
      field === "name" || field === "items" ? text : good[field],
    );
    assert.deepEqual(Object.keys(checkDeclaration(values)), ["name", "items"], text);
  }
  for (const name of ["J. R. Example", "Dr. Example", "Zoë O'Neil-Ex"])
    assert.deepEqual(errorsFor({ name }), [], name);
  assert.equal(readValues(() => "a\r\nb\u0000c").name, "a b c");
  assert.equal(readValues(() => undefined).name, "");
});

test("the order number is normalised for matching, not rejected for its form", () => {
  assert.equal(orderKey("# CMORDER 01"), "cmorder01");
  assert.deepEqual(errorsFor({ orderNumber: "1234" }), []);
  assert.deepEqual(errorsFor({ orderNumber: "see spam.example" }), [
    "orderNumber",
  ]);
  assert.equal(matchState("A@x.test", { email: "a@x.test" }), "match");
  assert.equal(matchState("b@x.test", { email: "a@x.test" }), "other-email");
  assert.equal(matchState("a@x.test", null), "no-order");
  assert.equal(parseStatus("nonsense"), "open");
});

test("stored declarations and mails to strangers are limited", () => {
  assert.equal(storeLimits.network.limit, 5);
  assert.ok(storeLimits.total.limit > storeLimits.order.limit);
  assert.ok(strangerMailLimits.recipient.limit <= 2);
  assert.ok(strangerMailLimits.total.limit < storeLimits.total.limit);
});

test("the time of receipt names date, time and zone", () => {
  const text = receiptTime(new Date("2026-12-22T14:00:05Z")).replace(/\s/g, " ");
  assert.match(text, /December 22, 2026/);
  assert.match(text, /3:00:05 PM GMT\+1/);
});
