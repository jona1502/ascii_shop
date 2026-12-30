import test from "node:test";
import assert from "node:assert/strict";

// Entries are written by many actions and versions, so reading them has to
// cope with any address bar value and any JSON.
const load = () => import("../lib/audit-rules.ts");

const none = { from: null, to: null, action: null, target: null, id: null };

test("the filter reads valid values from the address", async () => {
  const { parseAuditFilter } = await load();
  assert.deepEqual(
    parseAuditFilter({
      from: "2026-12-01",
      to: "2026-12-22",
      action: "two-factor.reset",
      target: "Product",
      id: "forest-night",
      page: "3",
    }),
    {
      filter: {
        from: "2026-12-01",
        to: "2026-12-22",
        action: "two-factor.reset",
        target: "Product",
        id: "forest-night",
      },
      page: 3,
    },
  );
});

test("invalid filter values are ignored", async () => {
  const { parseAuditFilter } = await load();
  assert.deepEqual(
    parseAuditFilter({
      from: "2026-02-30",
      to: "yesterday",
      action: "a b",
      target: "x\0y",
      id: "x".repeat(65),
      page: "-2",
    }),
    { filter: none, page: 1 },
  );
  // A range that ends before it starts is dropped as a whole.
  assert.deepEqual(
    parseAuditFilter({ from: "2026-12-02", to: "2026-12-01" }).filter,
    none,
  );
  assert.equal(parseAuditFilter({ action: ["order.note", "x"] }).filter.action, "order.note");
});

test("the query uses Berlin days", async () => {
  const { buildAuditWhere } = await load();
  assert.deepEqual(buildAuditWhere(none), {});
  assert.deepEqual(
    buildAuditWhere({ ...none, from: "2026-12-01", to: "2026-12-01", action: "order.note" }),
    {
      AND: [
        { action: "order.note" },
        {
          createdAt: {
            gte: new Date("2026-11-30T23:00:00Z"),
            lt: new Date("2026-12-01T23:00:00Z"),
          },
        },
      ],
    },
  );
  assert.deepEqual(buildAuditWhere({ ...none, target: "order", id: "abc" }), {
    AND: [{ targetType: "order" }, { targetId: "abc" }],
  });
});

test("links keep the filter", async () => {
  const { auditHref, targetHistoryHref } = await load();
  assert.equal(auditHref(none, 1), "/admin/audit");
  assert.equal(
    auditHref({ ...none, action: "order.note", id: "a1" }, 2),
    "/admin/audit?action=order.note&id=a1&page=2",
  );
  assert.equal(targetHistoryHref("user", "u1"), "/admin/audit?target=user&id=u1");
});

test("changed fields are listed with old and new value", async () => {
  const { describeChanges } = await load();
  assert.deepEqual(
    describeChanges(
      "catalog.scene.update",
      { price: 399, status: "DRAFT", featured: false },
      { price: 499, status: "LIVE", featured: false },
    ).rows,
    [
      { field: "Price", kind: "changed", before: "€3.99", after: "€4.99" },
      { field: "Status", kind: "changed", before: "DRAFT", after: "LIVE" },
    ],
  );
});

test("values on one side only are not shown as changes", async () => {
  const { describeChanges } = await load();
  assert.deepEqual(
    describeChanges(
      "order.refund",
      { refundedAmount: 0 },
      { amount: 500, refundId: "re_1", status: null },
    ).rows,
    [
      { field: "Refunded amount", kind: "removed", before: "€0.00", after: null },
      { field: "Amount", kind: "added", before: null, after: "€5.00" },
      { field: "Refund id", kind: "added", before: null, after: "re_1" },
      { field: "Status", kind: "added", before: null, after: "none" },
    ],
  );
  // Written without any values, like two-factor.enable.
  assert.deepEqual(describeChanges("two-factor.enable", null, null), { rows: [], more: 0 });
});

test("equal values are kept when nothing else differs", async () => {
  const { describeChanges } = await load();
  assert.deepEqual(
    describeChanges("order.note", { noteLength: 4 }, { noteLength: 4 }).rows,
    [{ field: "Note length", kind: "same", before: "4", after: "4" }],
  );
});

test("stored timestamps are shown in Berlin time", async () => {
  const { describeChanges } = await load();
  const shown = (text) => describeChanges("x.y", null, { at: text }).rows[0].after;
  assert.equal(shown("2026-12-22T23:30:00.000Z"), "Dec 23, 2026, 12:30 AM");
  assert.equal(shown("2026-12-22"), "2026-12-22");
  assert.equal(shown("2026-99-99T99:99:00Z"), "2026-99-99T99:99:00Z");
});

test("unknown shapes stay readable and bounded", async () => {
  const { describeChanges } = await load();
  assert.deepEqual(describeChanges("x.y", null, "plain").rows, [
    { field: "Value", kind: "added", before: null, after: "plain" },
  ]);
  assert.deepEqual(
    describeChanges("x.y", [1, 2], { nested: { on: true, list: [] } }).rows,
    [
      { field: "Value", kind: "removed", before: "1, 2", after: null },
      { field: "Nested › on", kind: "added", before: null, after: "yes" },
      { field: "Nested › list", kind: "added", before: null, after: "empty" },
    ],
  );
  // Keys that are data, such as scene slugs, stay as they are.
  assert.equal(
    describeChanges("catalog.scene.reorder", { "forest-night": 1 }, { "forest-night": 2 }).rows[0].field,
    "forest-night",
  );
  let deep = "end";
  for (let level = 0; level < 20000; level++) deep = [deep];
  assert.equal(describeChanges("x.y", null, { deep }).rows.length, 1);
  const wide = describeChanges(
    "x.y",
    null,
    Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`k${i}`, i])),
  );
  assert.equal(wide.rows.length, 50);
  assert.equal(wide.more, 30);
  const hostile = describeChanges("x.y", null, JSON.parse('{"__proto__": 1, "toString": 2}'));
  assert.equal(hostile.rows.length, 2);
});

test("new actions and targets get a name without a code change", async () => {
  const { actionLabel, targetLabel, targetPath } = await load();
  assert.equal(actionLabel("order.revoke_links"), "Order · revoke links");
  assert.equal(actionLabel("two-factor.backup-code"), "Two factor · backup code");
  assert.equal(actionLabel(""), "Unknown action");
  assert.equal(targetLabel("user"), "Account");
  assert.equal(targetLabel("Product"), "Scene");
  assert.equal(targetLabel("gift_card"), "Gift card");
  assert.equal(targetPath("order", "a1"), "/admin/orders/a1");
  assert.equal(targetPath("user", "u1"), "/admin/customers/u1");
  assert.equal(targetPath("Product", "forest"), "/admin/catalog/forest");
  assert.equal(targetPath("Setting", null), "/admin/settings");
  assert.equal(targetPath("export", null), "/admin/exports");
  assert.equal(targetPath("order", "../x"), null);
  assert.equal(targetPath("gift_card", "g1"), null);
  assert.equal(targetPath("constructor", "g1"), null);
});

test("long values keep their full text", async () => {
  const { describeChanges } = await load();
  const start = "a".repeat(1000);
  const [row] = describeChanges(
    "catalog.scene.update",
    { description: `${start} old end` },
    { description: `${start} new end` },
  ).rows;
  assert.equal(row.before, `${start} old end`);
  assert.equal(row.after, `${start} new end`);
});

test("the preview of a long value shows where it differs", async () => {
  const { preview, previewLength } = await load();
  assert.equal(preview("short", "other"), "short");
  const long = "a".repeat(1000);
  assert.equal(preview(long), `${"a".repeat(previewLength)}…`);
  const before = `${long}OLD${long}`;
  const after = `${long}NEW${long}`;
  for (const [text, other, word] of [
    [before, after, "OLD"],
    [after, before, "NEW"],
  ]) {
    const shown = preview(text, other);
    assert.ok(shown.startsWith("…a") && shown.endsWith("a…"), shown);
    assert.ok(shown.includes(word), shown);
    assert.ok(shown.length <= previewLength + 2);
  }
  // One value continues where the other stops.
  assert.ok(preview(`${long}MORE`, long).endsWith("aMORE"));
});

test("discount steps are put into words", async () => {
  const { describeChanges } = await import("../lib/audit-rules.ts");
  const { rows } = describeChanges(
    "settings.update",
    { quantityDiscounts: [] },
    { quantityDiscounts: [{ quantity: 3, percent: 15 }] },
  );
  assert.equal(rows[0].before, "empty");
  assert.equal(rows[0].after, "15% off from 3 scenes");
});

test("a category entry has a label and links to its page", async () => {
  const { targetLabel, targetPath, recordPaths } = await import("../lib/audit-rules.ts");
  assert.equal(targetLabel("Category"), "Category");
  assert.equal(targetPath("Category", "cities"), "/admin/categories/cities");
  assert.equal(targetPath("Category", null), null);
  assert.ok(recordPaths.has("Category"));
});

test("custom orders are a target of the audit log", { todo: true }, async () => {
  const { targetLabel, targetPath, recordPaths } = await import("../lib/audit-rules.ts");
  assert.equal(targetLabel("customOrder"), "Custom order");
  assert.equal(targetPath("customOrder", "c1"), "/admin/custom/c1");
  assert.ok(recordPaths.has("customOrder"));
});
