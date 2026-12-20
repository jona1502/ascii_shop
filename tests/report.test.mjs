import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/report.ts");

const base = {
  email: "a@example.com",
  paymentIntentId: null,
  currency: "eur",
  refundedAmount: 0,
  items: [],
  createdAt: new Date("2026-12-01T10:00:00Z"),
};
const order = (id, over) => ({ ...base, id, status: "PAID", country: "DE", ...over });

const orders = [
  order("a", { total: 1190, subtotal: 1000, tax: 190, items: [{ scene: "ocean", package: "4k", price: 1190, name: "Ocean" }] }),
  order("b", {
    total: 2380, subtotal: 2000, tax: 380, country: "DE", refundedAmount: 1190, status: "PARTIALLY_REFUNDED",
    items: [
      { scene: "ocean", package: "hd", price: 1190, name: "Ocean" },
      { scene: "forest", package: "hd", price: 1190, name: "Forest" },
    ],
  }),
  order("c", { total: 1200, subtotal: 1000, tax: 200, country: "FR", items: [{ scene: "forest", package: "4k", price: 1200, name: null }] }),
  order("d", { total: 1000, subtotal: null, tax: null, country: null, items: [{ scene: "forest", package: "hd", price: 1000, name: null }] }),
  order("e", { total: 900, subtotal: 900, tax: 0, country: "US" }),
  order("f", { total: 500, subtotal: 420, tax: 80, status: "PENDING" }),
];

test("rateOf snaps to known rates and flags unknowns", { todo: true }, async () => {
  const { rateOf } = await load();
  assert.equal(rateOf({ total: 1190, subtotal: 1000, tax: 190 }), 19);
  assert.equal(rateOf({ total: 1070, subtotal: 1000, tax: 70 }), 7);
  assert.equal(rateOf({ total: 1200, subtotal: null, tax: 200 }), 20);
  assert.equal(rateOf({ total: 900, subtotal: 900, tax: 0 }), 0);
  assert.equal(rateOf({ total: 1000, subtotal: null, tax: null }), null);
  assert.equal(rateOf({ total: 0, subtotal: 0, tax: 0 }), null);
  assert.equal(rateOf({ total: 1112, subtotal: 1000, tax: 112 }), null);
});

test("summarize totals ignore pending orders and keep unknown tax", { todo: true }, async () => {
  const { summarize } = await load();
  const s = summarize(orders);
  assert.equal(s.orders, 5);
  assert.equal(s.gross, 1190 + 2380 + 1200 + 1000 + 900);
  assert.equal(s.tax, 190 + 380 + 200);
  assert.equal(s.net, s.gross - s.tax);
  assert.equal(s.refunds, 1190);
  assert.equal(s.unknownTaxOrders, 1);
  assert.equal(s.average, Math.round(s.gross / 5));
});

test("net after refunds removes the tax share of the refund", { todo: true }, async () => {
  const { summarize } = await load();
  const s = summarize([orders[1]]);
  // half refunded: kept gross 1190, kept tax 190, kept net 1000
  assert.equal(s.netAfterRefunds, 1000);
});

test("empty input yields zeros", { todo: true }, async () => {
  const { summarize } = await load();
  const s = summarize([]);
  assert.equal(s.orders, 0);
  assert.equal(s.average, 0);
  assert.deepEqual(s.scenes, []);
  assert.deepEqual(s.byCountry, []);
});

test("top scenes count items and sum item prices", { todo: true }, async () => {
  const { summarize } = await load();
  const { scenes } = summarize(orders);
  assert.deepEqual(scenes[0], { scene: "forest", count: 3, revenue: 1190 + 1200 + 1000 });
  assert.deepEqual(scenes[1], { scene: "ocean", count: 2, revenue: 2380 });
});

test("revenue by country puts unknown last", { todo: true }, async () => {
  const { summarize } = await load();
  const { byCountry } = summarize(orders);
  assert.deepEqual(byCountry.map((r) => r.key), ["DE", "FR", "US", null]);
  const de = byCountry[0];
  assert.equal(de.count, 2);
  assert.equal(de.gross, 3570);
  assert.equal(de.tax, 570);
  assert.equal(de.net, 3000);
  assert.equal(de.refunded, 1190);
  const unknown = byCountry[3];
  assert.equal(unknown.net, 1000);
  assert.equal(unknown.tax, 0);
});

test("revenue by rate sorts rates ascending with unknown last", { todo: true }, async () => {
  const { summarize } = await load();
  const { byRate } = summarize(orders);
  assert.deepEqual(byRate.map((r) => r.key), [0, 19, 20, null]);
  assert.equal(byRate[1].count, 2);
});

test("ossRows groups by country and rate", { todo: true }, async () => {
  const { ossRows } = await load();
  const rows = ossRows([...orders, order("g", { total: 1190, subtotal: 1000, tax: 190 })]);
  assert.deepEqual(
    rows.map((r) => [r.country, r.rate, r.count]),
    [["DE", 19, 3], ["FR", 20, 1], ["US", 0, 1], [null, null, 1]],
  );
  assert.equal(rows[0].net, 3000);
});
