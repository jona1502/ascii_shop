import test from "node:test";
import assert from "node:assert/strict";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

const load = () => import("../lib/custom-order.ts");

const earlier = new Date("2026-12-01T00:00:00.000Z");
const later = new Date("2026-12-02T00:00:00.000Z");
const paid = { status: "PAID", stripeSessionId: "cs_test_1" };
const row = (extra = {}) => ({
  id: "c1",
  userId: "u1",
  status: "IN_PROGRESS",
  orderId: "o1",
  order: paid,
  user: { banned: false },
  customerReadAt: null,
  shopReadAt: null,
  lastMessageAt: null,
  approvedAt: null,
  ...extra,
});
const tables = (extra, messages = []) => ({
  customOrder: [row(extra)],
  customMessage: messages,
});

test("a draft takes the price of the server", { todo: true }, async () => {
  const { createDraft } = await load();
  const fake = fakeDb();
  const brief = { motif: "pet", description: "My dog", screen: "" };
  await createDraft("u1", { ...brief, rights: "on", priceCents: 1 }, fake.db);
  const [draft] = fake.table("customOrder");
  assert.equal(draft.priceCents, 999);
  assert.equal(draft.userId, "u1");
  assert.equal(draft.description, "My dog");
  assert.equal("rights" in draft, false);
  await assert.rejects(createDraft("", brief, fake.db));
  await assert.rejects(createDraft("u1", { ...brief, motif: "logo" }, fake.db));
});

test("an order is found for its owner only", { todo: true }, async () => {
  const { findForUser } = await load();
  const fake = fakeDb(tables());
  assert.equal((await findForUser("c1", "u1", fake.db)).id, "c1");
  assert.equal(await findForUser("c1", "u2", fake.db), null);
  // Without a user the filter must not fall away.
  assert.equal(await findForUser("c1", undefined, fake.db), null);
});

test("a message marks the order read for its author", { todo: true }, async () => {
  const { addMessage } = await load();
  const fake = fakeDb(tables());
  const result = await addMessage(
    { customOrderId: "c1", author: "CUSTOMER", body: " hi\u200b " },
    fake.db,
  );
  assert.equal(result.ok, true);
  assert.equal(result.notify, true);
  assert.equal(result.status, "IN_PROGRESS");
  assert.equal(result.reopened, false);
  assert.equal(result.userId, "u1");
  assert.equal(fake.table("customMessage")[0].body, "hi");
  const [order] = fake.table("customOrder");
  assert.ok(order.lastMessageAt);
  assert.equal(order.customerReadAt, order.lastMessageAt);
  assert.equal(order.shopReadAt, null);
});

test("the recipient is told once until they have read", { todo: true }, async () => {
  const { addMessage } = await load();
  const unread = { customOrderId: "c1", author: "SHOP", createdAt: later };
  const send = (readAt) =>
    addMessage(
      { customOrderId: "c1", author: "SHOP", body: "hi" },
      fakeDb(tables({ customerReadAt: readAt }, [{ ...unread }])).db,
    );
  assert.equal((await send(earlier)).notify, false);
  assert.equal((await send(null)).notify, false);
  assert.equal((await send(new Date("2026-12-03"))).notify, true);
});

test("a customer message reopens a preview, a shop message does not", { todo: true }, async () => {
  const { addMessage } = await load();
  for (const status of ["PREVIEW", "APPROVED"]) {
    const fake = fakeDb(tables({ status, approvedAt: earlier }));
    const shop = await addMessage(
      { customOrderId: "c1", author: "SHOP", body: "look" },
      fake.db,
    );
    assert.equal(shop.status, status);
    const result = await addMessage(
      { customOrderId: "c1", author: "CUSTOMER", body: "change it" },
      fake.db,
    );
    assert.equal(result.status, "IN_PROGRESS");
    assert.equal(result.reopened, true);
    assert.equal(fake.table("customOrder")[0].approvedAt, null);
  }
});

test("drafts, foreign and refunded orders take no message", { todo: true }, async () => {
  const { addMessage } = await load();
  const send = async (extra, input = {}) => {
    const fake = fakeDb(tables(extra));
    const result = await addMessage(
      { customOrderId: "c1", author: "CUSTOMER", body: "hi", ...input },
      fake.db,
    );
    assert.equal(fake.table("customMessage").length, result.ok ? 1 : 0);
    return result.ok;
  };
  assert.equal(await send({ status: "DRAFT", order: null }), false);
  assert.equal(await send({}, { userId: "u2" }), false);
  assert.equal(await send({}, { body: "  " }), false);
  for (const status of ["REFUNDED", "DISPUTED"]) {
    assert.equal(await send({ order: { ...paid, status } }), false, status);
    assert.equal(
      await send({ order: { ...paid, status } }, { author: "SHOP" }),
      true,
    );
  }
  assert.equal(
    await send({ order: { ...paid, status: "PARTIALLY_REFUNDED" } }),
    true,
  );
  assert.equal(await send({ status: "DELIVERED" }), true);
});

test("a move needs the old status, the right actor and the owner", { todo: true }, async () => {
  const { moveStatus } = await load();
  const fake = fakeDb(tables({ status: "PREVIEW" }));
  const approve = { customOrderId: "c1", from: "PREVIEW", to: "APPROVED" };
  const move = (input) => moveStatus(input, fake.db);
  assert.equal(await move({ ...approve, actor: "shop" }), false);
  assert.equal(await move({ ...approve, actor: "customer" }), false);
  assert.equal(await move({ ...approve, actor: "customer", userId: "u2" }), false);
  assert.equal(await move({ ...approve, actor: "customer", userId: "u1" }), true);
  assert.ok(fake.table("customOrder")[0].approvedAt);
  // The status has moved on since.
  assert.equal(await move({ ...approve, actor: "customer", userId: "u1" }), false);
  const deliver = { customOrderId: "c1", from: "APPROVED", to: "DELIVERED" };
  assert.equal(await move({ ...deliver, actor: "shop" }), true);
  assert.ok(fake.table("customOrder")[0].deliveredAt);
});

test("only a payment with its order opens a draft", { todo: true }, async () => {
  const { moveStatus } = await load();
  const fake = fakeDb(tables({ status: "DRAFT", orderId: null, order: null }));
  const open = {
    customOrderId: "c1",
    from: "DRAFT",
    to: "IN_PROGRESS",
    actor: "webhook",
  };
  assert.equal(await moveStatus(open, fake.db), false);
  assert.equal(await moveStatus({ ...open, orderId: "o9" }, fake.db), true);
  assert.equal(fake.table("customOrder")[0].orderId, "o9");
  assert.equal(await moveStatus({ ...open, orderId: "o10" }, fake.db), false);
});

test("reading sets the marker of the reader", { todo: true }, async () => {
  const { markRead } = await load();
  const fake = fakeDb(tables());
  await markRead("c1", "SHOP", fake.db);
  assert.ok(fake.table("customOrder")[0].shopReadAt);
  assert.equal(fake.table("customOrder")[0].customerReadAt, null);
  await markRead("c1", "CUSTOMER", fake.db, "u2");
  assert.equal(fake.table("customOrder")[0].customerReadAt, null);
});

test("open orders are paid, undelivered and not refunded", { todo: true }, async () => {
  const { countOpen } = await load();
  const fake = fakeDb({
    customOrder: [
      row(),
      row({ id: "c2", status: "PREVIEW" }),
      row({ id: "c3", status: "APPROVED" }),
      row({ id: "draft", status: "DRAFT", order: null }),
      row({ id: "done", status: "DELIVERED" }),
      row({ id: "refunded", order: { ...paid, status: "REFUNDED" } }),
      // Deleted or anonymized: nobody waits for it in the shop.
      row({ id: "gone", userId: null, user: null }),
      row({ id: "banned", user: { banned: true } }),
    ],
  });
  assert.equal(await countOpen(fake.db), 3);
});

test("an order is held back until it is delivered", { todo: true }, async () => {
  const { isOpenCustomOrder } = await load();
  const fake = fakeDb({
    customOrder: [row(), row({ id: "c2", orderId: "o2", status: "DELIVERED" })],
  });
  assert.equal(await isOpenCustomOrder("o1", fake.db), true);
  assert.equal(await isOpenCustomOrder("o2", fake.db), false);
  assert.equal(await isOpenCustomOrder("other", fake.db), false);
});
