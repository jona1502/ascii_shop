import test from "node:test";
import assert from "node:assert/strict";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

const service = () => import("../lib/custom-chat.ts");
const account = () => import("../lib/account-downloads.ts");

const earlier = new Date("2026-12-01T00:00:00.000Z");
const later = new Date("2026-12-02T00:00:00.000Z");
const user = { id: "u1", name: "Ada Lovelace", email: "ada@example.test" };
const paid = {
  id: "o1",
  status: "PAID",
  stripeSessionId: "cs_test_1",
  total: 999,
  country: "DE",
};

const row = (extra = {}) => ({
  id: "c1",
  userId: "u1",
  user,
  motif: "city",
  description: "Harbour",
  screen: "2560x1440",
  priceCents: 999,
  status: "IN_PROGRESS",
  orderId: "o1",
  order: paid,
  createdAt: earlier,
  customerReadAt: null,
  shopReadAt: null,
  lastMessageAt: null,
  messages: [],
  ...extra,
});

test("the shop list names the customer and the wish", { todo: true }, async () => {
  const { listForShop } = await service();
  const { db } = fakeDb({ customOrder: [row(), row({ id: "d", status: "DRAFT" })] });
  const orders = await listForShop({ db });
  assert.equal(orders.length, 1);
  const [order] = orders;
  assert.deepEqual(order.customer, { name: user.name, email: user.email });
  assert.equal(order.description, "Harbour");
  assert.equal(order.screen, "2560x1440");
  assert.equal(order.priceCents, 999);
  assert.equal(order.createdAt, earlier);
});

test("a deleted or anonymized account shows no address", { todo: true }, async () => {
  const { shopCustomer } = await service();
  assert.deepEqual(shopCustomer(null), { name: "Deleted account", email: null });
  assert.deepEqual(
    shopCustomer({ id: "u1", name: "", email: "deleted-u1@anonymized.invalid" }),
    { name: "Anonymized account", email: null },
  );
  assert.deepEqual(shopCustomer({ ...user, name: "" }), {
    name: "No name",
    email: user.email,
  });
});

test("the shop detail counts the orders and loads no secrets", { todo: true }, async () => {
  const { detailForShop } = await service();
  const own = { userId: "u1", status: "PAID", stripeSessionId: "cs_test_1" };
  const { db, calls } = fakeDb({
    customOrder: [row(), row({ id: "d", status: "DRAFT" })],
    order: [
      { id: "o1", ...own },
      { id: "o2", ...own },
      { id: "o3", ...own, status: "PENDING" },
      { id: "o4", ...own, userId: "u2" },
    ],
  });
  const detail = await detailForShop("c1", { db });
  assert.equal(detail.orderCount, 2);
  assert.equal(detail.customOrderCount, 1);
  assert.deepEqual(detail.customer, { name: user.name, email: user.email });
  const [{ args }] = calls;
  assert.equal(args.include, undefined);
  assert.doesNotMatch(
    JSON.stringify(args.select),
    /password|session(?!Id)|token|accounts/i,
  );
  assert.equal(await detailForShop("d", { db }), null);
  assert.equal(await detailForShop("nope", { db }), null);
});

test("the shop detail of a deleted account counts nothing", { todo: true }, async () => {
  const { detailForShop } = await service();
  const { db } = fakeDb({ customOrder: [row({ userId: null, user: null })] });
  const detail = await detailForShop("c1", { db });
  assert.equal(detail.customer.email, null);
  assert.equal(detail.orderCount, null);
  assert.equal(detail.customOrderCount, null);
});

test("the overview counts orders in progress and unread", { todo: true }, async () => {
  const { countsForShop } = await service();
  const active = { user: { banned: false } };
  const { db } = fakeDb({
    customOrder: [
      row({ ...active, lastMessageAt: earlier }),
      row({ ...active, id: "c2", lastMessageAt: later, shopReadAt: earlier }),
      row({ ...active, id: "c3", lastMessageAt: earlier, shopReadAt: later }),
      row({ ...active, id: "c4", status: "DELIVERED" }),
      row({ ...active, id: "c5", order: { ...paid, status: "REFUNDED" } }),
      row({ id: "d", status: "DRAFT", lastMessageAt: later }),
    ],
  });
  assert.deepEqual(await countsForShop({ db }), {
    total: 5,
    inProgress: 3,
    unread: 2,
  });
});

const accountOrder = (extra = {}, custom = {}) => ({
  id: "o1",
  userId: "u1",
  createdAt: earlier,
  items: [{ id: "i1", scene: "custom_c1", links: [] }],
  customOrder: row({ lastMessageAt: later, customerReadAt: earlier, ...custom }),
  ...extra,
});

test("the account orders hold the custom order of their owner", { todo: true }, async () => {
  const { getAccountOrders } = await account();
  const { db } = fakeDb({ order: [accountOrder()] });
  const [order] = await getAccountOrders("u1", db);
  assert.equal(order.customOrder.id, "c1");
  assert.equal(order.customOrder.motif, "city");
  assert.equal(order.customOrder.screen, "2560x1440");
  assert.equal(order.customOrder.description, "Harbour");
  assert.equal(order.customOrder.status, "IN_PROGRESS");
  assert.equal(order.customOrder.unread, true);
});

test("a custom order whose payment went to no account stays listed", { todo: true }, async () => {
  const { getAccountOrders } = await account();
  const { db } = fakeDb({ order: [accountOrder({ userId: null })] });
  const orders = await getAccountOrders("u1", db);
  assert.equal(orders.length, 1);
  assert.equal(orders[0].customOrder.id, "c1");
});

test("another account sees nothing of a custom order", { todo: true }, async () => {
  const { getAccountOrders } = await account();
  const { db } = fakeDb({ order: [accountOrder({ userId: "u2" })] });
  const [order] = await getAccountOrders("u2", db);
  assert.equal(order.customOrder, null);
  assert.deepEqual(await getAccountOrders("u3", db), []);
});
