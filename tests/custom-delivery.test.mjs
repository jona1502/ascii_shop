// No download links before a custom order is delivered.
import test from "node:test";
import assert from "node:assert/strict";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

process.env.STRIPE_SECRET_KEY = "sk_test_x";
process.env.BETTER_AUTH_URL = "https://shop.example";
process.env.RESEND_API_KEY = "re_x";
process.env.EMAIL_FROM = "shop@example.test";

const order = {
  id: "o1",
  stripeSessionId: "cs_test_1",
  status: "PAID",
  email: "a@example.test",
  userId: "u1",
  createdAt: new Date("2026-12-30T10:00:00Z"),
  consentAt: new Date("2026-12-30T09:59:00Z"),
  consentText: "I ask you to start <now>.",
  currency: "eur",
  total: 999,
  mailedAt: null,
  items: [
    { id: "i1", scene: "custom_c1", name: "Custom wallpaper", price: 999 },
  ],
  customOrder: { id: "c1", status: "IN_PROGRESS" },
};
const tables = {
  order: [order],
  customOrder: [{ id: "c1", orderId: "o1", status: "IN_PROGRESS" }],
  orderItem: [{ orderId: "o1", scene: "custom_c1" }],
};
// The one client every server module uses, see lib/db.ts.
const fake = fakeDb(tables);
globalThis.prisma = fake.db;

test("an order waits for its delivery", async () => {
  const { awaitsDelivery } = await import("../lib/custom-order-rules.ts");
  assert.equal(awaitsDelivery(null, ["aurora"]), false);
  assert.equal(awaitsDelivery({ status: "IN_PROGRESS" }, ["custom_c1"]), true);
  assert.equal(awaitsDelivery({ status: "APPROVED" }, ["custom_c1"]), true);
  assert.equal(awaitsDelivery({ status: "DELIVERED" }, ["custom_c1"]), false);
  // Paid, but the draft was gone: there is nothing to deliver either.
  assert.equal(awaitsDelivery(null, ["custom_c1"]), true);
});

test("an order without its draft is held back too", async () => {
  const { isOpenCustomOrder } = await import("../lib/custom-order.ts");
  const orphan = fakeDb({
    orderItem: [
      { orderId: "o2", scene: "custom_c2" },
      { orderId: "o3", scene: "customs" },
    ],
  });
  assert.equal(await isOpenCustomOrder("o2", orphan.db), true);
  assert.equal(await isOpenCustomOrder("o3", orphan.db), false);
});

test("no links are made for an open custom order", async () => {
  const { createSignedLinks } = await import("../lib/r2.ts");
  await assert.rejects(createSignedLinks("o1"), /not delivered/);
  assert.equal(fake.table("downloadLink").length, 0);
});

test("delivery sends the confirmation once, without links", async (t) => {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    sent.push(JSON.parse(init.body));
    return Response.json({ id: "mail1" });
  });
  // A mail about the chat must not count as the confirmation.
  const { sendCustomMail } = await import("../lib/email.ts");
  await sendCustomMail({
    customOrderId: "c1",
    orderId: "o1",
    userId: "u1",
    to: order.email,
  });
  assert.equal(fake.table("emailLog")[0].kind, "custom_message");
  sent.length = 0;
  const { deliverOrderMail } = await import("../lib/order-delivery.ts");
  assert.equal(await deliverOrderMail("o1"), "sent");
  assert.equal(await deliverOrderMail("o1"), "already");
  assert.equal(sent.length, 1);
  const [mail] = sent;
  assert.equal(mail.subject, "Order confirmation");
  assert.match(mail.html, /https:\/\/shop\.example\/account\/custom\/c1/);
  assert.match(mail.text, /€9\.99/);
  assert.ok(mail.text.includes(order.consentText));
  assert.doesNotMatch(mail.html, /\/download\//);
  // The delivery mail still has to go out later.
  assert.equal(fake.table("order")[0].mailedAt, null);
  assert.equal(fake.table("emailLog")[1].kind, "custom_order");
});

test("the account offers nothing before the delivery", async () => {
  const { accountRefusal, libraryCards } = await import(
    "../lib/account-library.ts"
  );
  const held = { ...order, downloadsRevokedAt: null, awaitsDelivery: true };
  assert.equal(accountRefusal(held, false, {}), "forbidden");
  const items = [
    { id: "i1", scene: "custom_c1", package: "komplett", linkRevoked: false },
  ];
  assert.deepEqual(libraryCards([{ ...held, items }], new Map(), {}), []);
});

test("an open custom order is not listed as waiting for a mail", async () => {
  const { unsentMailWhere } = await import("../lib/order-admin-rules.ts");
  assert.ok(
    unsentMailWhere({}).AND.some(
      (part) => part.NOT?.customOrder?.is?.status?.not === "DELIVERED",
    ),
  );
});

test("a cart cannot hold a custom scene", async () => {
  const { resolveEntries } = await import("../lib/catalog-rules.ts");
  const product = (slug) => ({
    slug,
    available: true,
    packages: [{ id: "komplett", price: 300, files: ["a.png"] }],
  });
  const entry = (scene) => ({ scene, package: "komplett" });
  const found = resolveEntries(
    [product("aurora"), product("custom_c1")],
    [entry("aurora"), entry("custom_c1")],
  );
  assert.ok(found[0]);
  assert.equal(found[1], null);
});
