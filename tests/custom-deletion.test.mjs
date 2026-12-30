// An account with paid work outstanding is not deleted by its owner, and no
// message goes into a chat that was erased.
import test from "node:test";
import assert from "node:assert/strict";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

const fake = fakeDb();
globalThis.prisma = fake.db;

function store(status = "IN_PROGRESS", payment = "PAID", extra = {}) {
  fake.table("customOrder").splice(0, Infinity, {
    id: "c1",
    userId: "u1",
    orderId: "o1",
    status,
    description: "My street",
    order: { status: payment },
    ...extra,
  });
  fake.table("customMessage").splice(0, Infinity, {
    id: "m1",
    customOrderId: "c1",
    author: "SHOP",
    body: "hi",
  });
}
const erase = async () =>
  (await import("../lib/account-deletion.ts")).eraseForDeletion("u1");

test("deletion is refused while a paid custom order waits", { todo: true }, async () => {
  for (const status of ["IN_PROGRESS", "PREVIEW", "APPROVED"])
    for (const payment of ["PAID", "PARTIALLY_REFUNDED"]) {
      store(status, payment);
      const { refused } = await erase();
      assert.match(refused, /chat.*support/s, `${status} ${payment}`);
      assert.equal(fake.table("customOrder")[0].description, "My street");
      assert.equal(fake.table("customMessage").length, 1);
    }
});

test("deletion works after delivery or refund", { todo: true }, async () => {
  for (const [status, payment] of [
    ["DELIVERED", "PAID"],
    ["PREVIEW", "REFUNDED"],
    ["PREVIEW", "DISPUTED"],
  ]) {
    store(status, payment);
    assert.equal((await erase()).refused, undefined, `${status} ${payment}`);
    assert.equal(fake.table("customOrder")[0].description, "");
    assert.equal(fake.table("customMessage").length, 0);
  }
});

test("an erased chat takes no message and shows as closed", { todo: true }, async () => {
  const { addMessage } = await import("../lib/custom-order.ts");
  const { chatView } = await import("../lib/custom-chat.ts");
  store("IN_PROGRESS", "PAID", { description: "" });
  for (const author of ["SHOP", "CUSTOMER"]) {
    const result = await addMessage({ customOrderId: "c1", author, body: "hi" });
    assert.equal(result.ok, false, author);
  }
  const erased = { status: "IN_PROGRESS", description: "", order: null, messages: [] };
  assert.equal(chatView(erased).locked, "ERASED");
});

test("the alert speaks of anonymizing only", { todo: true }, async () => {
  const { alertMail } = await import("../lib/notify-rules.ts");
  const mail = alertMail("custom-abandoned", { orderId: "o1" }, undefined);
  assert.match(mail.lines[0], /was anonymized/);
  assert.doesNotMatch(mail.lines[0], /deleted/);
});
