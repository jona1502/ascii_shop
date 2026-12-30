// A custom order has one order mail, its confirmation. It never carries
// download links, and it counts as the confirmation everywhere.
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
// The one client every server module uses, see lib/db.ts.
const fake = fakeDb({
  order: [order],
  customOrder: [{ id: "c1", orderId: "o1", status: "IN_PROGRESS" }],
});
globalThis.prisma = fake.db;

test("the confirmation goes out once and sets mailedAt", { todo: true }, async (t) => {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    sent.push({
      ...JSON.parse(init.body),
      key: new Headers(init.headers).get("idempotency-key"),
    });
    return Response.json({ id: "mail1" });
  });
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
  assert.match(mail.key, /^custom-confirmation\/o1\//);
  assert.ok(fake.table("order")[0].mailedAt);

  // A resend, as both resend routes make it: not under the key of the first.
  const { sendOrderMail } = await import("../lib/email.ts");
  await sendOrderMail("o1", true);
  assert.equal(sent.length, 2);
  assert.equal(sent[1].subject, "Order confirmation");
  assert.equal(sent[1].key, null);
  assert.equal(fake.table("downloadLink").length, 0);
});

test("a custom scene is never a card of the library", { todo: true }, async () => {
  const { libraryCards } = await import("../lib/account-library.ts");
  const items = [
    { id: "i1", scene: "custom_c1", package: "komplett", linkRevoked: false },
  ];
  const paid = { ...order, downloadsRevokedAt: null, items };
  assert.deepEqual(libraryCards([paid], new Map(), {}), []);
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
