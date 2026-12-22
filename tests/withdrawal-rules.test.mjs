import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { render } from "react-email";
import "./helpers/tsx.mjs";
import { alertKey, alertMail } from "../lib/notify-rules.ts";
import {
  checkDeclaration,
  matchState,
  maxLengths,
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

test("a huge value is refused before any pattern runs over it", () => {
  const huge = `a@${".".repeat(1_000_000)}@`;
  const started = performance.now();
  for (const field of Object.keys(maxLengths)) {
    const values = readValues((name) => (name === field ? huge : good[name]));
    assert.ok(values[field].length <= maxLengths[field] + 1, field);
    assert.deepEqual(Object.keys(checkDeclaration(values)), [field]);
    assert.deepEqual(errorsFor({ [field]: huge }), [field]);
  }
  assert.ok(performance.now() - started < 1000);
});

test("unusual but valid email addresses are accepted", () => {
  for (const email of [
    "o'brien@example.com",
    "tom&jerry@example.com",
    "no#1@example.com",
    "50%off@example.com",
    "why?@example.com",
    "ada+shop.de@mail.example.co.uk",
  ])
    assert.deepEqual(errorsFor({ email }), [], email);
});

test("an email address cannot add recipients, markup or links", () => {
  for (const email of [
    "a@x.test\r\nBcc: b@x.test",
    "a@x.test;b@x.test",
    "Ada <a@x.test>",
    '"a"@x.test',
    "a@x.test?subject=hello",
    "a@x.te&st",
    "=?utf-8?q?b=40y=2Etest?=@x.test",
    "ada+www.spam.example@x.test",
    "ada+spam.example/win?id=1@x.test",
    "a://b@x.test",
    "a@b@x.test",
    "a@.test",
    "a@test.",
  ]) {
    const values = readValues((field) =>
      field === "email" ? email : good[field],
    );
    assert.deepEqual(Object.keys(checkDeclaration(values)), ["email"], email);
  }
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
  assert.deepEqual(errorsFor({ orderNumber: "# -" }), ["orderNumber"]);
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

test("the confirmation mail states content, date and time of receipt", async () => {
  const { WithdrawalEmail } = await import("../emails/templates.tsx");
  const element = createElement(WithdrawalEmail, {
    withdrawal: {
      ...good,
      items: "Cologne by Day",
      createdAt: new Date("2026-12-22T14:00:05Z"),
    },
    supportEmail: "help@example.test",
  });
  const text = (await render(element, { plainText: true })).replace(/\s+/g, " ");
  for (const part of [
    "Received on December 22, 2026",
    "3:00:05 PM GMT+1",
    `I withdraw from the contract for order ${good.orderNumber}.`,
    "Name: Ada Example",
    "Only these items: Cologne by Day",
    "ada@example.test",
  ])
    assert.ok(text.includes(part), part);
});

test("the confirmation mail escapes the address", async () => {
  const { WithdrawalEmail } = await import("../emails/templates.tsx");
  const email = "o'brien&co#1%?@example.com";
  const element = createElement(WithdrawalEmail, {
    withdrawal: { ...good, email, createdAt: new Date() },
  });
  const html = await render(element);
  assert.ok(html.includes("o&#x27;brien&amp;co#1%?@example.com"));
  assert.ok(!html.includes("href="));
  assert.ok((await render(element, { plainText: true })).includes(email));
});

test("the operator gets one mail per order, one per hour without", () => {
  assert.equal(
    alertKey("withdrawal", { orderId: "o1", withdrawalId: "w1" }),
    "notify:withdrawal:o1",
  );
  assert.equal(alertKey("withdrawal", { withdrawalId: "w1" }), "notify:withdrawal");
  const mail = alertMail("withdrawal", { withdrawalId: "w1" }, "https://shop.example");
  assert.equal(mail.url, "https://shop.example/admin/withdrawals");
});
