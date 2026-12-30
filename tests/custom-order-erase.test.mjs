import test from "node:test";
import assert from "node:assert/strict";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

const load = () => import("../lib/custom-order-erase.ts");

const order = (id, extra = {}) => ({
  id,
  userId: "u1",
  orderId: null,
  status: "DRAFT",
  description: "My street",
  ...extra,
});
const paid = (id, extra) =>
  order(id, { orderId: `o-${id}`, status: "IN_PROGRESS", ...extra });
const tables = () => ({
  user: [{ id: "u1", email: "ann@example.com", name: "Ann" }],
  customOrder: [
    order("draft"),
    paid("mine"),
    paid("other", { userId: "u2" }),
  ],
  customMessage: [
    { id: "m1", customOrderId: "mine", body: "my address" },
    { id: "m2", customOrderId: "other", body: "keep" },
  ],
  customAttachment: [
    { id: "a1", messageId: "m1", key: "custom-orders/mine/a.jpg" },
    { id: "a2", messageId: "m2", key: "custom-orders/other/b.jpg" },
  ],
});
const ids = (fake, table) => fake.table(table).map((row) => row.id);

function assertErased(fake) {
  assert.deepEqual(ids(fake, "customOrder"), ["mine", "other"]);
  const [mine, other] = fake.table("customOrder");
  assert.equal(mine.description, "");
  assert.equal(mine.orderId, "o-mine");
  assert.equal(other.description, "My street");
  assert.deepEqual(ids(fake, "customMessage"), ["m2"]);
  assert.deepEqual(ids(fake, "customAttachment"), ["a2"]);
}

test("erasing keeps the paid row and none of its texts", async () => {
  const { eraseCustomOrders } = await load();
  const fake = fakeDb(tables());
  assert.deepEqual(await eraseCustomOrders(fake.db, { userId: "u1" }), {
    draftsDeleted: 1,
    ordersScrubbed: 1,
    messagesDeleted: 1,
    attachmentKeys: ["custom-orders/mine/a.jpg"],
    unfulfilled: [{ customOrderId: "mine", orderId: "o-mine" }],
  });
  assertErased(fake);
});

test("anonymizing erases the custom orders and audits counts only", async () => {
  const fake = fakeDb(tables());
  globalThis.prisma = fake.db;
  const { anonymizeCustomer } = await import("../lib/customer-anonymize.ts");
  const entries = [];
  const result = await anonymizeCustomer("u1", "ann@example.com", async (entry) =>
    entries.push(entry),
  );
  assert.equal(result.customDraftsDeleted, 1);
  assert.equal(result.customOrdersScrubbed, 1);
  assert.equal(result.customMessagesDeleted, 1);
  assert.deepEqual(result.attachmentKeys, ["custom-orders/mine/a.jpg"]);
  assert.equal(entries[0].after.customOrdersScrubbed, 1);
  assert.equal("attachmentKeys" in entries[0].after, false);
  assertErased(fake);
});
