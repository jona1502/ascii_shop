import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const load = () => import("../lib/custom-order-rules.ts");

const statuses = ["DRAFT", "IN_PROGRESS", "PREVIEW", "APPROVED", "DELIVERED"];
const id = "cm5x0a1b2000008l4abcdefgh";

test("paths, price and item name are fixed", { todo: true }, async () => {
  const rules = await load();
  assert.equal(rules.customPath, "/custom");
  assert.equal(rules.customAccountPath(id), `/account/custom/${id}`);
  assert.equal(rules.customPriceCents, 999);
  assert.equal(rules.customItemName, "Custom wallpaper");
});

test("the scene of an order fits the cart and leads back to it", { todo: true }, async () => {
  const { customScene, customOrderIdOf } = await load();
  const scene = customScene(id);
  assert.equal(scene, `custom_${id}`);
  assert.equal(customOrderIdOf(scene), id);
  // The patterns of parseCartEntry in lib/cart.ts.
  const cart = readFileSync(new URL("../lib/cart.ts", import.meta.url), "utf8");
  assert.ok(cart.includes("/^[a-z0-9_]{1,48}$/.test(value.scene)"));
  assert.ok(cart.includes("/^[a-z0-9_]{1,24}$/.test(value.package)"));
  assert.match(scene, /^[a-z0-9_]{1,48}$/);
  for (const other of ["aurora", "custom_", "custom_A", "custom_a_b", "x_custom_a"])
    assert.equal(customOrderIdOf(other), null, other);
});

test("text keeps its lines and loses invisible characters", { todo: true }, async () => {
  const { cleanText } = await load();
  assert.equal(
    cleanText("  a\r\nb\rc\u2028d \n\n\n\n e\t\tf  ", 100),
    "a\nb\nc\nd\n\ne f",
  );
  assert.equal(
    cleanText("a\u0000b\u0007c\u200bd\u202ee\ufefff\ud800g", 100),
    "a b cdefg",
  );
  assert.equal(cleanText(7, 10), "");
  assert.equal(cleanText("\u200b \n ", 10), "");
  // Far over the limit: cut, and still too long.
  assert.equal(cleanText("x".repeat(100), 10).length, 11);
});

test("a brief needs a motif, a description and the rights", { todo: true }, async () => {
  const { readBrief, checkBrief } = await load();
  const form = {
    motif: "city",
    description: " Cologne\r\nat night ",
    screen: "",
    rights: "on",
  };
  const values = readBrief((field) => form[field]);
  assert.deepEqual(values, { ...form, description: "Cologne\nat night" });
  assert.deepEqual(checkBrief(values), {});
  const empty = readBrief(() => null);
  assert.deepEqual(Object.keys(checkBrief(empty)).sort(), [
    "description",
    "motif",
    "rights",
  ]);
  assert.ok(checkBrief({ ...values, screen: "1x1" }).screen);
  assert.ok(checkBrief({ ...values, rights: "" }).rights);
  assert.deepEqual(
    checkBrief({ ...values, description: "x".repeat(1000) }),
    {},
  );
  const long = readBrief((field) =>
    field === "description" ? "x".repeat(1001) : form[field],
  );
  assert.ok(checkBrief(long).description);
});

test("a message is cleaned and at most 2000 characters", { todo: true }, async () => {
  const { checkMessage } = await load();
  assert.deepEqual(checkMessage(" hi\u200b "), { body: "hi", error: null });
  assert.ok(checkMessage("  ").error);
  assert.ok(checkMessage(undefined).error);
  assert.equal(checkMessage("x".repeat(2000)).error, null);
  assert.ok(checkMessage("x".repeat(2001)).error);
});

test("every status has a label for customer and admin", { todo: true }, async () => {
  const { customerStatusLabels, adminStatusLabels } = await load();
  for (const labels of [customerStatusLabels, adminStatusLabels])
    assert.deepEqual(Object.keys(labels), statuses);
});

test("each actor makes exactly the moves of the status table", { todo: true }, async () => {
  const { canMove } = await load();
  const allowed = {
    webhook: ["DRAFT>IN_PROGRESS"],
    customer: [
      "PREVIEW>IN_PROGRESS",
      "PREVIEW>APPROVED",
      "APPROVED>IN_PROGRESS",
    ],
    shop: [
      "IN_PROGRESS>PREVIEW",
      "IN_PROGRESS>DELIVERED",
      "PREVIEW>IN_PROGRESS",
      "PREVIEW>DELIVERED",
      "APPROVED>IN_PROGRESS",
      "APPROVED>DELIVERED",
    ],
  };
  for (const [actor, moves] of Object.entries(allowed)) {
    const found = statuses.flatMap((from) =>
      statuses
        .filter((to) => canMove(from, to, actor))
        .map((to) => `${from}>${to}`),
    );
    assert.deepEqual(found.sort(), [...moves].sort(), actor);
  }
});

test("the consent fits into Stripe metadata and names both points", { todo: true }, async () => {
  const { customConsentText } = await load();
  assert.ok(customConsentText.length <= 500);
  assert.match(customConsentText, /before the withdrawal period ends/);
  assert.match(customConsentText, /lose my right of withdrawal/);
});

test("limits of orders, messages and attachments", { todo: true }, async () => {
  const rules = await load();
  assert.equal(rules.customLimitKey("order", "u1"), "custom:order:u1");
  assert.ok(rules.customLimits.order.limit < rules.customLimits.message.limit);
  const { perMessage, CUSTOMER, SHOP } = rules.attachmentLimits;
  assert.equal(perMessage, 4);
  assert.equal(CUSTOMER.maxBytes, 10 * 1024 * 1024);
  assert.deepEqual(CUSTOMER.types, ["image/jpeg", "image/png", "image/webp"]);
  assert.ok(SHOP.types.includes("video/mp4"));
  assert.equal(rules.attachmentPrefix("abc"), "custom-orders/abc/");
});
