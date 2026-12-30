// An order is in progress or done. Only the shop moves between the two.
import test from "node:test";
import assert from "node:assert/strict";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

const statuses = ["DRAFT", "IN_PROGRESS", "DELIVERED"];
const paid = { status: "PAID", stripeSessionId: "cs_test_1" };

function setup(extra) {
  const fake = fakeDb({
    customOrder: [
      {
        id: "c1",
        userId: "u1",
        status: "IN_PROGRESS",
        description: "My street",
        orderId: "o1",
        order: paid,
        customerReadAt: null,
        shopReadAt: null,
        lastMessageAt: null,
        deliveredAt: null,
        ...extra,
      },
    ],
  });
  const audits = [];
  const mails = [];
  return {
    audits,
    mails,
    audit: async (entry) => audits.push(entry),
    deps: { db: fake.db, mail: async (mail) => mails.push(mail), later: () => mails.push("later") },
    order: () => fake.table("customOrder")[0],
    db: fake.db,
  };
}

test("three statuses, one label each, and Done", { todo: true }, async () => {
  const { customStatusLabels } = await import("../lib/custom-order-rules.ts");
  assert.deepEqual(Object.keys(customStatusLabels), statuses);
  assert.equal(customStatusLabels.DELIVERED, "Done");
});

test("the payment opens, the shop finishes and reopens", { todo: true }, async () => {
  const { canMove } = await import("../lib/custom-order-rules.ts");
  const moves = (actor) =>
    statuses.flatMap((from) =>
      statuses.filter((to) => canMove(from, to, actor)).map((to) => `${from}>${to}`),
    );
  assert.deepEqual(moves("webhook"), ["DRAFT>IN_PROGRESS"]);
  assert.deepEqual(moves("shop").sort(), [
    "DELIVERED>IN_PROGRESS",
    "IN_PROGRESS>DELIVERED",
  ]);
  assert.deepEqual(moves("customer"), []);
});

test("mark as done and reopen are audited and mail nobody", { todo: true }, async () => {
  const { changeStatus } = await import("../lib/custom-chat.ts");
  const { deps, order, audit, audits, mails } = setup();
  assert.equal(await changeStatus("c1", "reopen", audit, deps), false);
  assert.equal(await changeStatus("c1", "done", audit, deps), true);
  assert.equal(order().status, "DELIVERED");
  assert.ok(order().deliveredAt);
  assert.equal(await changeStatus("c1", "done", audit, deps), false);
  assert.equal(await changeStatus("c1", "reopen", audit, deps), true);
  assert.equal(order().status, "IN_PROGRESS");
  assert.equal(order().deliveredAt, null);
  assert.deepEqual(audits.map(({ action }) => action), [
    "custom_order.done",
    "custom_order.reopen",
  ]);
  assert.deepEqual(mails, []);
});

test("one button, none for a locked order", { todo: true }, async () => {
  const { shopAction } = await import("../lib/custom-chat-rules.ts");
  assert.equal(shopAction("IN_PROGRESS", null), "done");
  assert.equal(shopAction("DELIVERED", null), "reopen");
  assert.equal(shopAction("DRAFT", null), null);
  for (const lock of ["REFUNDED", "DISPUTED", "ERASED"])
    assert.equal(shopAction("IN_PROGRESS", lock), null);
});

test("writing on a done order leaves it done", async () => {
  const { addMessage } = await import("../lib/custom-order.ts");
  const { db, order } = setup({ status: "DELIVERED" });
  const sent = await addMessage(
    { customOrderId: "c1", author: "CUSTOMER", body: "Thank you", userId: "u1" },
    db,
  );
  assert.equal(sent.ok, true);
  assert.equal(order().status, "DELIVERED");
});
