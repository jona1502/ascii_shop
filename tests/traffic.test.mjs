import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/traffic.ts");
const row = (day, views, visitors) => ({ day, views, visitors });

test("berlinDayOf follows Berlin midnight", { todo: true }, async () => {
  const { berlinDayOf } = await load();
  assert.equal(berlinDayOf(new Date("2026-12-21T22:59:59Z")), "2026-12-21");
  assert.equal(berlinDayOf(new Date("2026-12-21T23:00:00Z")), "2026-12-22");
  assert.equal(berlinDayOf(new Date("2026-06-30T22:00:00Z")), "2026-07-01");
});

test("series fills missing days with zeros", { todo: true }, async () => {
  const { buildSeries } = await load();
  const series = buildSeries([row("2026-12-02", 5, 2)], "2026-12-01", "2026-12-03", "2026-12-20");
  assert.equal(series.unit, "day");
  assert.deepEqual(series.points, [
    { key: "2026-12-01", views: 0, visitors: 0 },
    { key: "2026-12-02", views: 5, visitors: 2 },
    { key: "2026-12-03", views: 0, visitors: 0 },
  ]);
});

test("series stops at today and is empty for a future period", { todo: true }, async () => {
  const { buildSeries } = await load();
  const current = buildSeries([], "2026-12-30", "2027-01-02", "2026-12-31");
  assert.deepEqual(current.points.map((p) => p.key), ["2026-12-30", "2026-12-31"]);
  assert.deepEqual(buildSeries([], "2027-01-01", "2027-01-31", "2026-12-31").points, []);
});

test("series groups periods longer than 92 days by month", { todo: true }, async () => {
  const { buildSeries } = await load();
  assert.equal(buildSeries([], "2026-10-01", "2026-12-31", "2027-02-01").unit, "day");
  const series = buildSeries(
    [row("2026-09-30", 1, 1), row("2026-10-01", 4, 2), row("2026-10-31", 6, 3)],
    "2026-09-30",
    "2026-12-31",
    "2027-02-01",
  );
  assert.equal(series.unit, "month");
  assert.deepEqual(series.points, [
    { key: "2026-09", views: 1, visitors: 1 },
    { key: "2026-10", views: 10, visitors: 5 },
    { key: "2026-11", views: 0, visitors: 0 },
    { key: "2026-12", views: 0, visitors: 0 },
  ]);
});

test("ratio is null without visitors", { todo: true }, async () => {
  const { ratio } = await load();
  assert.equal(ratio(3, 0), null);
  assert.equal(ratio(0, 4), 0);
  assert.equal(ratio(3, 12), 0.25);
});

test("labelPath names known pages and keeps unknown paths", { todo: true }, async () => {
  const { labelPath } = await load();
  assert.equal(labelPath("/"), "Home");
  assert.equal(labelPath("/cart"), "Cart");
  assert.equal(labelPath("/product/aurora"), "Product: aurora");
  assert.equal(labelPath("/category/nature"), "Category: nature");
  assert.equal(labelPath("/checkout/success"), "Checkout success");
  assert.equal(labelPath("/something/else"), "/something/else");
  assert.equal(labelPath("/constructor"), "/constructor");
});

test("niceMax rounds up to an even, clean axis maximum", { todo: true }, async () => {
  const { niceMax } = await load();
  assert.equal(niceMax(0), 2);
  assert.equal(niceMax(1), 2);
  assert.equal(niceMax(3), 4);
  assert.equal(niceMax(7), 8);
  assert.equal(niceMax(37), 40);
  assert.equal(niceMax(130), 200);
  assert.equal(niceMax(1000), 1000);
});
