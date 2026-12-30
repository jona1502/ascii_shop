// Delivering the pack of a custom order.
import test from "node:test";
import assert from "node:assert/strict";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

process.env.STRIPE_SECRET_KEY = "sk_test_x";

const id = "c123";
const slug = `custom_${id}`;
const load = () => import("../lib/custom-handover.ts");

/** A paid, approved order with all files in storage. */
async function setup({ order = {}, payment = {}, gone = [] } = {}) {
  const { packFileNames } = await import("../lib/pack-files.ts");
  const names = packFileNames(slug);
  const fake = fakeDb({
    customOrder: [
      {
        id,
        userId: "u1",
        status: "APPROVED",
        priceCents: 999,
        orderId: "o1",
        order: {
          status: "PAID",
          stripeSessionId: "cs_test_1",
          email: "a@example.test",
          items: [{ scene: slug, package: "komplett" }],
          ...payment,
        },
        ...order,
      },
    ],
  });
  const stored = new Map(
    names
      .filter((name) => !gone.includes(name))
      .map((name) => [
        `${slug}/${name}`,
        {
          state: "present",
          size: 7,
          contentType: name.endsWith(".mp4") ? "video/mp4" : "image/png",
        },
      ]),
  );
  const state = { mails: [], audits: [], mailFails: false };
  const deps = {
    db: fake.db,
    head: async (key) => stored.get(key) ?? { state: "missing" },
    mail: async (orderId) => {
      if (state.mailFails) throw new Error("down");
      state.mails.push(orderId);
      return "sent";
    },
  };
  const audit = async (entry) => state.audits.push(entry);
  const run = async (input = {}) => {
    const { deliverCustomOrder } = await load();
    return deliverCustomOrder({ customOrderId: id, ...input }, audit, deps);
  };
  return { fake, names, stored, state, run };
}

const untouched = ({ fake, state }) => {
  assert.equal(fake.table("product").length, 0);
  assert.equal(state.audits.length, 0);
  assert.equal(state.mails.length, 0);
};

test("the expected files are those the publish command makes", { todo: true }, async () => {
  const { createRequire } = await import("node:module");
  const { packFiles } = createRequire(import.meta.url)(
    "../scripts/publish-rules",
  );
  const { packFileNames } = await import("../lib/pack-files.ts");
  assert.deepEqual(
    packFileNames(slug),
    packFiles(slug).map((file) => file.name),
  );
});

test("an incomplete pack is refused with the missing names", { todo: true }, async () => {
  const gone = [`${slug}-art.png`, `${slug}-1920x1080.mp4`];
  const shop = await setup({ gone });
  const result = await shop.run();
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  for (const name of gone) assert.ok(result.error.includes(name), name);
  untouched(shop);
});

test("an empty file or a wrong type does not count", { todo: true }, async () => {
  const shop = await setup();
  shop.stored.set(`${slug}/${shop.names[0]}`, {
    state: "present",
    size: 0,
    contentType: "video/mp4",
  });
  assert.equal((await shop.run()).ok, false);
  untouched(shop);
});

test("only a paid order without refund or dispute is delivered", { todo: true }, async () => {
  for (const payment of [
    { status: "PENDING" },
    { status: "REFUNDED" },
    { status: "DISPUTED" },
    { email: "removed" },
    { items: [] },
  ]) {
    const { anonymizedEmail } = await import("../lib/customer-rules.ts");
    if (payment.email) payment.email = anonymizedEmail("u1");
    const shop = await setup({ payment });
    const result = await shop.run({ confirm: true });
    assert.equal(result.ok, false, JSON.stringify(payment));
    untouched(shop);
  }
});

test("without the approval it asks first", { todo: true }, async () => {
  const shop = await setup({ order: { status: "PREVIEW" } });
  const asked = await shop.run();
  assert.equal(asked.needsConfirm, true);
  untouched(shop);
  assert.equal((await shop.run({ confirm: true })).ok, true);
});

test("delivery makes the private package once and mails", { todo: true }, async () => {
  const shop = await setup();
  assert.deepEqual(await shop.run(), { ok: true, mail: "sent" });
  const [product] = shop.fake.table("product");
  assert.equal(product.slug, slug);
  assert.equal(product.customOrderId, id);
  assert.equal(product.status, "DRAFT");
  assert.equal(product.name, "Custom wallpaper");
  assert.equal(product.price, 999);
  const [category] = shop.fake.table("category");
  assert.equal(category.hidden, true);
  assert.equal(product.categoryId, category.id);
  assert.deepEqual(
    shop.fake.table("productFile").map((file) => file.key),
    shop.names,
  );
  assert.equal(shop.fake.table("customOrder")[0].status, "DELIVERED");
  assert.equal(shop.state.audits.length, 1);
  assert.equal(shop.state.audits[0].action, "custom_order.deliver");
  assert.deepEqual(shop.state.mails, ["o1"]);

  // Repeated: nothing twice. The mail itself is sent once by its own rule.
  assert.equal((await shop.run()).ok, true);
  assert.equal(shop.fake.table("product").length, 1);
  assert.equal(shop.fake.table("productFile").length, shop.names.length);
  assert.equal(shop.state.audits.length, 1);
});

test("a failed mail leaves the order delivered", { todo: true }, async () => {
  const shop = await setup();
  shop.state.mailFails = true;
  assert.deepEqual(await shop.run(), { ok: true, mail: "failed" });
  assert.equal(shop.fake.table("customOrder")[0].status, "DELIVERED");
});
