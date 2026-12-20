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

test("rateOf snaps to known rates and flags unknowns", async () => {
  const { rateOf } = await load();
  assert.equal(rateOf({ total: 1190, subtotal: 1000, tax: 190 }), 19);
  assert.equal(rateOf({ total: 1070, subtotal: 1000, tax: 70 }), 7);
  assert.equal(rateOf({ total: 1200, subtotal: null, tax: 200 }), 20);
  assert.equal(rateOf({ total: 900, subtotal: 900, tax: 0 }), 0);
  assert.equal(rateOf({ total: 1000, subtotal: null, tax: null }), null);
  assert.equal(rateOf({ total: 0, subtotal: 0, tax: 0 }), null);
  assert.equal(rateOf({ total: 1112, subtotal: 1000, tax: 112 }), null);
});

test("summarize totals ignore pending orders and keep unknown tax", async () => {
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

test("net after refunds removes the tax share of the refund", async () => {
  const { summarize } = await load();
  const s = summarize([orders[1]]);
  // half refunded: kept gross 1190, kept tax 190, kept net 1000
  assert.equal(s.netAfterRefunds, 1000);
});

test("empty input yields zeros", async () => {
  const { summarize } = await load();
  const s = summarize([]);
  assert.equal(s.orders, 0);
  assert.equal(s.average, 0);
  assert.deepEqual(s.scenes, []);
  assert.deepEqual(s.byCountry, []);
});

test("top scenes count items and sum item prices", async () => {
  const { summarize } = await load();
  const { scenes } = summarize(orders);
  assert.deepEqual(scenes[0], { scene: "forest", count: 3, revenue: 1190 + 1200 + 1000 });
  assert.deepEqual(scenes[1], { scene: "ocean", count: 2, revenue: 2380 });
});

test("revenue by country puts unknown last", async () => {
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

test("revenue by rate sorts rates ascending with unknown last", async () => {
  const { summarize } = await load();
  const { byRate } = summarize(orders);
  assert.deepEqual(byRate.map((r) => r.key), [0, 19, 20, null]);
  assert.equal(byRate[1].count, 2);
});

test("ossRows groups by country and rate", async () => {
  const { ossRows } = await load();
  const rows = ossRows([...orders, order("g", { total: 1190, subtotal: 1000, tax: 190 })]);
  assert.deepEqual(
    rows.map((r) => [r.country, r.rate, r.count]),
    [["DE", 19, 3], ["FR", 20, 1], ["US", 0, 1], [null, null, 1]],
  );
  assert.equal(rows[0].net, 4000);
});

const TODO = { todo: "report fixes" };

test("summarize excludes orders without stored tax from net, tax and net after refunds", TODO, async () => {
  const { summarize } = await load();
  const s = summarize(orders);
  assert.equal(s.gross, 6670);
  assert.equal(s.tax, 770);
  assert.equal(s.net, 4900);
  assert.equal(s.netAfterRefunds, 3900);
  assert.equal(s.unknownTaxOrders, 1);
  const unknown = s.byCountry.find((r) => r.key === null);
  assert.deepEqual([unknown.gross, unknown.net, unknown.tax], [1000, 0, 0]);
});

test("ossRows nets a fully refunded order to zero tax", TODO, async () => {
  const { ossRows } = await load();
  const [row] = ossRows([
    order("r", { total: 1190, subtotal: 1000, tax: 190, refundedAmount: 1190, status: "REFUNDED" }),
  ]);
  assert.equal(row.refunded, 1190);
  assert.equal(row.taxRefunded, 190);
  assert.equal(row.netAfterRefunds, 0);
});

test("ossRows applies proportional rounding to partial refunds", TODO, async () => {
  const { ossRows } = await load();
  const [row] = ossRows([orders[1]]);
  assert.equal(row.taxRefunded, 190);
  assert.equal(row.netAfterRefunds, 1000);
});

test("ossRows puts orders without tax only into the unknown bucket", TODO, async () => {
  const { ossRows } = await load();
  const rows = ossRows([
    orders[0],
    order("u1", { total: 1000, subtotal: null, tax: null, country: "DE", refundedAmount: 100 }),
    order("u2", { total: 500, subtotal: null, tax: null, country: null }),
  ]);
  assert.equal(rows.length, 2);
  const unknown = rows.find((r) => r.unknownTax);
  assert.deepEqual(
    [unknown.country, unknown.rate, unknown.count, unknown.gross, unknown.refunded],
    [null, null, 2, 1500, 100],
  );
  assert.equal(unknown.net, null);
  assert.equal(unknown.tax, null);
  assert.equal(unknown.taxRefunded, null);
  assert.equal(unknown.netAfterRefunds, null);
  const de = rows.find((r) => !r.unknownTax);
  assert.equal(de.count, 1);
  assert.equal(de.gross, 1190);
});

test("capOrders flags periods above the limit and drops the rows", TODO, async () => {
  const { capOrders, MAX_REPORT_ORDERS } = await load();
  assert.equal(MAX_REPORT_ORDERS, 50000);
  assert.deepEqual(capOrders([1, 2, 3], 3), { orders: [1, 2, 3], tooLarge: false });
  assert.deepEqual(capOrders([1, 2, 3, 4], 3), { orders: [], tooLarge: true });
});
