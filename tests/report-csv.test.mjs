import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/report-csv.ts");
const BOM = "\uFEFF";

const order = (over) => ({
  id: "o1",
  createdAt: new Date("2026-12-01T23:30:00Z"),
  email: "a@example.com",
  paymentIntentId: "pi_123",
  status: "PAID",
  country: "DE",
  total: 1190,
  subtotal: 1000,
  tax: 190,
  currency: "eur",
  refundedAmount: 0,
  items: [{ scene: "ocean", package: "4k", price: 1190, name: "Ocean, 4K" }],
  ...over,
});

test("csvCell escapes quotes, commas and line breaks", async () => {
  const { csvCell } = await load();
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell('a "b"'), '"a ""b"""');
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell("a\nb"), '"a\nb"');
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(42), "42");
});

test("csvCell neutralises formula injection", async () => {
  const { csvCell } = await load();
  assert.equal(csvCell("=1+1"), "'=1+1");
  assert.equal(csvCell("+49"), "'+49");
  assert.equal(csvCell("-1"), "'-1");
  assert.equal(csvCell("@sum"), "'@sum");
  assert.equal(csvCell("\t=x"), "'\t=x");
  assert.equal(csvCell('=HYPERLINK("x","y")'), `"'=HYPERLINK(""x"",""y"")"`);
});

test("eur formats cents with a dot and two places", async () => {
  const { eur, csvCell } = await load();
  assert.equal(csvCell(eur(1190)), "11.90");
  assert.equal(csvCell(eur(5)), "0.05");
  assert.equal(csvCell(eur(0)), "0.00");
  assert.equal(csvCell(eur(-250)), "-2.50");
  assert.equal(csvCell(eur(null)), "");
});

test("toCsv starts with a BOM and uses CRLF", async () => {
  const { toCsv } = await load();
  assert.equal(toCsv(["a", "b"], [["1", null]]), `${BOM}a,b\r\n1,\r\n`);
});

test("orders csv uses Berlin dates, EUR amounts and blanks for unknown tax", async () => {
  const { ordersCsv } = await load();
  const csv = ordersCsv([
    order({ refundedAmount: 190 }),
    order({ id: "o2", tax: null, subtotal: null, country: null, paymentIntentId: null }),
    order({ id: "o3", status: "PENDING" }),
  ]);
  const lines = csv.slice(1).split("\r\n");
  assert.equal(lines[0], "date,order_id,payment_intent,email,country,net,tax,gross,refunded,currency,status,discount,discount_code");
  assert.equal(lines[1], "2026-12-02,o1,pi_123,a@example.com,DE,10.00,1.90,11.90,1.90,EUR,PAID,0.00,");
  assert.equal(lines[2], "2026-12-02,o2,,a@example.com,,,,11.90,0.00,EUR,PAID,0.00,");
  assert.equal(lines[3], "");
  assert.equal(lines.length, 4);
});

test("orders csv protects the email column", async () => {
  const { ordersCsv } = await load();
  const csv = ordersCsv([order({ email: "=cmd|x@example.com" })]);
  assert.ok(csv.includes(",'=cmd|x@example.com,"));
});

test("oss csv has refund tax columns and blanks for the unknown bucket", async () => {
  const { ossCsv } = await load();
  const csv = ossCsv([
    { country: "DE", rate: 19, count: 1, gross: 1190, net: 1000, tax: 190, refunded: 1190, taxRefunded: 190, netAfterRefunds: 0, unknownTax: false },
    { country: null, rate: null, count: 2, gross: 1500, net: null, tax: null, refunded: 100, taxRefunded: null, netAfterRefunds: null, unknownTax: true },
  ]);
  const lines = csv.slice(1).split("\r\n");
  assert.equal(lines[0], "country,tax_rate_percent,net,tax,gross,refunded,tax_refunded,net_after_refunds,orders");
  assert.equal(lines[1], "DE,19,10.00,1.90,11.90,11.90,1.90,0.00,1");
  assert.equal(lines[2], "unknown,unknown,,,15.00,1.00,,,2");
});

test("discounts and list prices are exported, revenue is what was paid", async () => {
  const { ordersCsv, itemsCsv } = await load();
  const { summarize, ossRows } = await import("../lib/report.ts");
  const discounted = order({
    total: 700,
    subtotal: 588,
    tax: 112,
    discount: 200,
    discountCode: "=EVIL",
    items: [
      { scene: "a", package: "pack", name: "A", price: 350, listPrice: 450 },
      { scene: "b", package: "pack", name: "B", price: 350, listPrice: 450 },
    ],
  });
  const free = order({ id: "o2", total: 0, subtotal: 0, tax: 0, discount: 900, items: [] });
  assert.ok(ordersCsv([discounted]).includes(",2.00,'=EVIL\r\n"));
  assert.ok(itemsCsv([discounted]).includes(",3.50,EUR,PAID,4.50\r\n"));
  const summary = summarize([discounted, free]);
  assert.equal(summary.gross, 700);
  assert.equal(summary.discounts, 1100);
  assert.equal(summary.scenes[0].revenue, 350);
  assert.equal(summary.byRate.length, 1);
  assert.equal(ossRows([discounted, free]).length, 1);
});
