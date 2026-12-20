import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/report-period.ts");
// Wed 2026-12-16 10:30 Berlin (CET, UTC+1)
const now = new Date("2026-12-16T09:30:00Z");

test("today starts at Berlin midnight", { todo: true }, async () => {
  const { parsePeriod } = await load();
  const p = parsePeriod({ period: "today" }, now);
  assert.equal(p.from.toISOString(), "2026-12-15T23:00:00.000Z");
  assert.equal(p.to.toISOString(), "2026-12-16T23:00:00.000Z");
});

test("summer time uses UTC+2 day boundaries", { todo: true }, async () => {
  const { parsePeriod } = await load();
  const p = parsePeriod({ period: "today" }, new Date("2026-07-01T00:30:00Z"));
  assert.equal(p.from.toISOString(), "2026-06-30T22:00:00.000Z");
  assert.equal(p.to.toISOString(), "2026-07-01T22:00:00.000Z");
});

test("7d and 30d include today", { todo: true }, async () => {
  const { parsePeriod } = await load();
  assert.equal(parsePeriod({ period: "7d" }, now).from.toISOString(), "2026-12-09T23:00:00.000Z");
  assert.equal(parsePeriod({ period: "30d" }, now).from.toISOString(), "2026-11-16T23:00:00.000Z");
});

test("month, last month and year", { todo: true }, async () => {
  const { parsePeriod } = await load();
  const m = parsePeriod({ period: "month" }, now);
  assert.equal(m.from.toISOString(), "2026-11-30T23:00:00.000Z");
  assert.equal(m.to.toISOString(), "2026-12-31T23:00:00.000Z");
  const l = parsePeriod({ period: "lastmonth" }, now);
  assert.equal(l.from.toISOString(), "2026-10-31T23:00:00.000Z");
  assert.equal(l.to.toISOString(), "2026-11-30T23:00:00.000Z");
  const y = parsePeriod({ period: "year" }, now);
  assert.equal(y.from.toISOString(), "2025-12-31T23:00:00.000Z");
  assert.equal(y.to.toISOString(), "2026-12-31T23:00:00.000Z");
});

test("last month wraps over the year boundary", { todo: true }, async () => {
  const { parsePeriod } = await load();
  const l = parsePeriod({ period: "lastmonth" }, new Date("2027-01-10T12:00:00Z"));
  assert.equal(l.from.toISOString(), "2026-11-30T23:00:00.000Z");
  assert.equal(l.to.toISOString(), "2026-12-31T23:00:00.000Z");
});

test("custom range includes the to day", { todo: true }, async () => {
  const { parsePeriod } = await load();
  const p = parsePeriod({ from: "2026-03-28", to: "2026-03-29" }, now);
  assert.equal(p.key, "custom");
  assert.equal(p.from.toISOString(), "2026-03-27T23:00:00.000Z");
  // 2026-03-29 is the spring-forward day: 23h long
  assert.equal(p.to.toISOString(), "2026-03-29T22:00:00.000Z");
  assert.equal(p.fromDay, "2026-03-28");
  assert.equal(p.toDay, "2026-03-29");
});

test("invalid input falls back to 30d", { todo: true }, async () => {
  const { parsePeriod } = await load();
  for (const params of [
    {},
    { period: "bogus" },
    { from: "2026-02-30", to: "2026-03-01" },
    { from: "2026-03-05", to: "2026-03-01" },
    { from: "2026-03-01" },
    { from: ["2026-03-01"], to: "2026-03-02" },
  ]) {
    assert.equal(parsePeriod(params, now).key, "30d");
  }
});

test("custom range is capped at 5 years", { todo: true }, async () => {
  const { parsePeriod } = await load();
  assert.equal(parsePeriod({ from: "2010-01-01", to: "2026-01-01" }, now).key, "30d");
});
