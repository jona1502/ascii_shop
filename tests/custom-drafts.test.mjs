// The unpaid drafts of an account that goes: their Checkout Sessions must not
// stay payable.
import test from "node:test";
import assert from "node:assert/strict";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

const fake = fakeDb();
globalThis.prisma = fake.db;

function store({ order } = {}) {
  fake.table("user").splice(0, Infinity, {
    id: "u1",
    email: "ann@example.com",
    name: "Ann",
  });
  fake.table("customOrder").splice(0, Infinity, {
    id: "c1",
    userId: "u1",
    orderId: null,
    status: "DRAFT",
    description: "My street",
    stripeSessionId: "cs_test_1",
  });
  fake.table("order").splice(0, Infinity, ...(order ? [order] : []));
}

/** Stripe with one session in the given state, or out of reach. */
function stripe(status) {
  const state = { status };
  const sessions = {
    retrieve: async () => {
      if (state.status === "down") throw new Error("Stripe is down.");
      return { status: state.status };
    },
    expire: async () => void (state.status = "expired"),
  };
  return Object.assign(() => ({ checkout: { sessions } }), { state });
}

const drafts = () => fake.table("customOrder").map((row) => row.id);
const erase = async (api) =>
  (await import("../lib/account-deletion.ts")).eraseForDeletion("u1", api);
const anonymize = async (api) =>
  (await import("../lib/customer-anonymize.ts")).anonymizeCustomer(
    "u1",
    "ann@example.com",
    async () => {},
    api,
  );
const refunded = { id: "o1", stripeSessionId: "cs_test_1", status: "REFUNDED" };

test("deletion expires the open session of a draft", { todo: true }, async () => {
  store();
  const api = stripe("open");
  assert.equal((await erase(api)).refused, undefined);
  assert.equal(api.state.status, "expired");
  assert.deepEqual(drafts(), []);
});

test("deletion keeps a draft that was paid", { todo: true }, async () => {
  store();
  assert.match((await erase(stripe("complete"))).refused, /paid custom wallpaper/);
  assert.deepEqual(drafts(), ["c1"]);
  // Refunded by the operator: done with.
  store({ order: refunded });
  assert.equal((await erase(stripe("complete"))).refused, undefined);
  assert.deepEqual(drafts(), []);
});

test("nothing is deleted while Stripe cannot be asked", { todo: true }, async () => {
  store();
  assert.match((await erase(stripe("down"))).refused, /try again/);
  assert.equal(await anonymize(stripe("down")), "unchecked");
  assert.deepEqual(drafts(), ["c1"]);
  assert.equal(fake.table("user")[0].email, "ann@example.com");
});

test("anonymizing expires an open session, too", { todo: true }, async () => {
  store();
  const api = stripe("open");
  const result = await anonymize(api);
  assert.equal(api.state.status, "expired");
  assert.deepEqual(result.paidDrafts, []);
  assert.deepEqual(drafts(), []);
});

test("anonymizing keeps a paid draft without its brief", { todo: true }, async () => {
  store();
  const result = await anonymize(stripe("complete"));
  assert.deepEqual(result.paidDrafts, [
    { customOrderId: "c1", orderId: undefined },
  ]);
  assert.deepEqual(drafts(), ["c1"]);
  assert.equal(fake.table("customOrder")[0].description, "");
});

test("the alert for a payment without an order names the request", { todo: true }, async () => {
  const { alertKey, alertMail } = await import("../lib/notify-rules.ts");
  const detail = { customOrderId: "c1" };
  assert.equal(alertKey("custom-abandoned", detail), "notify:custom-abandoned:c1");
  const mail = alertMail("custom-abandoned", detail, undefined);
  assert.match(mail.lines.join(" "), /c1.*Stripe/s);
  assert.doesNotMatch(mail.lines.join(" "), /undefined/);
});
