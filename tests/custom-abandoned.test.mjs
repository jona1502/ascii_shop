// A paid custom order whose account goes: the operator hears of it.
import test from "node:test";
import assert from "node:assert/strict";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

const row = (id, status, payment = "PAID") => ({
  id,
  userId: "u1",
  orderId: `o-${id}`,
  status,
  description: "x",
  order: { status: payment },
});

test("erasing names the paid orders that still wait", { todo: true }, async () => {
  const { eraseCustomOrders } = await import("../lib/custom-order-erase.ts");
  const fake = fakeDb({
    customOrder: [
      row("open", "IN_PROGRESS"),
      row("approved", "APPROVED", "PARTIALLY_REFUNDED"),
      row("done", "DELIVERED"),
      row("refunded", "PREVIEW", "REFUNDED"),
      row("disputed", "PREVIEW", "DISPUTED"),
      { ...row("draft", "DRAFT"), orderId: null, order: null },
    ],
  });
  const { unfulfilled } = await eraseCustomOrders(fake.db, { userId: "u1" });
  assert.deepEqual(unfulfilled, [
    { customOrderId: "approved", orderId: "o-approved" },
    { customOrderId: "open", orderId: "o-open" },
  ]);
});

test("the alert names ids only", { todo: true }, async () => {
  const { alertMail, alertKey } = await import("../lib/notify-rules.ts");
  const detail = { orderId: "o1", customOrderId: "c1" };
  const mail = alertMail("custom-abandoned", detail, "https://shop.example");
  assert.match(mail.subject, /Custom order/);
  assert.match(mail.lines.join(" "), /o1.*[Rr]efund/s);
  assert.equal(mail.url, "https://shop.example/admin/orders/o1");
  assert.equal(
    alertKey("custom-abandoned", detail),
    "notify:custom-abandoned:o1",
  );
});
