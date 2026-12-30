import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

const rules = () => import("../lib/custom-chat-rules.ts");
const service = () => import("../lib/custom-chat.ts");

const earlier = new Date("2026-12-01T00:00:00.000Z");
const later = new Date("2026-12-02T00:00:00.000Z");
const paid = { status: "PAID", stripeSessionId: "cs_test_1" };
const user = { email: "ada@example.test", banned: false };

const row = (extra = {}) => ({
  id: "c1",
  userId: "u1",
  status: "IN_PROGRESS",
  orderId: "o1",
  order: paid,
  user,
  customerReadAt: null,
  shopReadAt: null,
  lastMessageAt: null,
  approvedAt: null,
  ...extra,
});

/** A service around a database in memory, with every outside call recorded. */
function setup(extra, messages = []) {
  const fake = fakeDb({ customOrder: [row(extra)], customMessage: messages });
  const sent = { mails: [], alerts: [], audits: [] };
  const claimed = new Set();
  const tasks = [];
  const state = { mailFails: false, allowed: true };
  const deps = {
    db: fake.db,
    withinLimit: async () => state.allowed,
    claim: async (key) => !claimed.has(key) && Boolean(claimed.add(key)),
    release: async (key) => claimed.delete(key),
    mail: async (mail) => {
      if (state.mailFails) throw new Error("down");
      sent.mails.push(mail);
    },
    notify: (kind, detail) => sent.alerts.push({ kind, ...detail }),
    later: (task) => tasks.push(task().catch(() => {})),
  };
  const audit = async (entry) => sent.audits.push(entry);
  return {
    fake,
    deps,
    sent,
    state,
    audit,
    done: () => Promise.all(tasks),
    order: () => fake.table("customOrder")[0],
    messages: () => fake.table("customMessage"),
  };
}

const fromCustomer = { customOrderId: "c1", author: "CUSTOMER", userId: "u1" };
const fromShop = { customOrderId: "c1", author: "SHOP" };

test("unread means a message after the last read", async () => {
  const { isUnread } = await rules();
  assert.equal(isUnread(null, null), false);
  assert.equal(isUnread(earlier, null), true);
  assert.equal(isUnread(later, earlier), true);
  assert.equal(isUnread(later, later), false);
});

test("the poll backs off on errors up to a limit", async () => {
  const { pollDelay } = await rules();
  assert.equal(pollDelay(0), 15_000);
  assert.equal(pollDelay(1), 30_000);
  assert.equal(pollDelay(2), 60_000);
  assert.equal(pollDelay(20), 300_000);
});

test("the status buttons of the shop per status", async () => {
  const { shopActions } = await rules();
  assert.deepEqual(shopActions("IN_PROGRESS", null), ["preview"]);
  assert.deepEqual(shopActions("PREVIEW", null), ["reopen"]);
  assert.deepEqual(shopActions("APPROVED", null), ["reopen"]);
  assert.deepEqual(shopActions("DELIVERED", null), []);
  assert.deepEqual(shopActions("DRAFT", null), []);
  assert.deepEqual(shopActions("IN_PROGRESS", "REFUNDED"), []);
});

test("the chat view is for the owner, without drafts for the shop", async () => {
  const { chatForCustomer, chatForShop } = await service();
  const message = {
    id: "m1",
    customOrderId: "c1",
    author: "SHOP",
    body: "hi",
    createdAt: later,
    attachments: [],
  };
  const { deps, order } = setup({ messages: [message] });
  const view = await chatForCustomer("c1", "u1", deps);
  assert.equal(view.status, "IN_PROGRESS");
  assert.equal(view.locked, null);
  assert.equal(view.messages[0].body, "hi");
  assert.equal(view.messages[0].at, later.toISOString());
  assert.equal(await chatForCustomer("c1", "u2", deps), null);
  assert.equal(await chatForCustomer("nope", "u1", deps), null);
  order().status = "DRAFT";
  assert.equal(await chatForShop("c1", deps), null);
});

test("a customer message is limited, owned and tells the operator once", async () => {
  const { sendMessage } = await service();
  const { deps, sent, state, messages, done } = setup();
  const foreign = await sendMessage({ ...fromCustomer, userId: "u2", body: "hi" }, deps);
  const unknown = await sendMessage({ ...fromCustomer, customOrderId: "x", body: "hi" }, deps);
  assert.equal(foreign.ok, false);
  assert.deepEqual(foreign, unknown);
  assert.equal((await sendMessage({ ...fromCustomer, userId: undefined, body: "hi" }, deps)).ok, false);
  assert.equal((await sendMessage({ ...fromCustomer, body: " " }, deps)).ok, false);
  state.allowed = false;
  assert.equal((await sendMessage({ ...fromCustomer, body: "hi" }, deps)).ok, false);
  assert.equal(messages().length, 0);
  state.allowed = true;
  assert.equal((await sendMessage({ ...fromCustomer, body: "one" }, deps)).ok, true);
  assert.equal((await sendMessage({ ...fromCustomer, body: "two" }, deps)).ok, true);
  await done();
  assert.deepEqual(sent.alerts, [
    { kind: "custom-message", customOrderId: "c1", shopReadAt: 0 },
  ]);
  assert.equal(sent.mails.length, 0);
});

test("a locked order takes no customer message", async () => {
  const { sendMessage } = await service();
  for (const status of ["REFUNDED", "DISPUTED"]) {
    const { deps, messages } = setup({ order: { ...paid, status } });
    assert.equal((await sendMessage({ ...fromCustomer, body: "hi" }, deps)).ok, false);
    assert.equal(messages().length, 0);
  }
});

test("one mail to the customer until they have read", async () => {
  const { sendMessage, markSeen } = await service();
  const { deps, sent, done } = setup();
  await sendMessage({ ...fromShop, body: "one" }, deps);
  await sendMessage({ ...fromShop, body: "two" }, deps);
  await done();
  assert.equal(sent.mails.length, 1);
  assert.deepEqual(sent.mails[0], {
    customOrderId: "c1",
    orderId: "o1",
    userId: "u1",
    to: user.email,
  });
  await new Promise((resolve) => setTimeout(resolve, 5));
  await markSeen("c1", "CUSTOMER", undefined, deps, "u1");
  await new Promise((resolve) => setTimeout(resolve, 5));
  await sendMessage({ ...fromShop, body: "three" }, deps);
  await done();
  assert.equal(sent.mails.length, 2);
});

test("a preview and a message together send one mail", async () => {
  const { sendMessage, changeStatus } = await service();
  for (const previewFirst of [true, false]) {
    const { deps, sent, done, audit } = setup();
    const preview = () => changeStatus("c1", "preview", audit, deps);
    const message = () => sendMessage({ ...fromShop, body: "look" }, deps);
    for (const step of previewFirst ? [preview, message] : [message, preview]) {
      await step();
      await done();
    }
    assert.equal(sent.mails.length, 1, `preview first: ${previewFirst}`);
  }
});

test("no mail to a deleted, anonymized or banned account", async () => {
  const { sendMessage } = await service();
  for (const extra of [
    { userId: null, user: null },
    { user: { ...user, banned: true } },
    { user: { ...user, email: "deleted-u1@anonymized.invalid" } },
  ]) {
    const { deps, sent, done, messages } = setup(extra);
    assert.equal((await sendMessage({ ...fromShop, body: "hi" }, deps)).ok, true);
    await done();
    assert.equal(sent.mails.length, 0);
    assert.equal(messages().length, 1);
  }
});

test("a failed mail keeps the message and frees the mail", async () => {
  const { sendMessage, changeStatus } = await service();
  const { deps, sent, state, done, messages, audit } = setup();
  state.mailFails = true;
  assert.equal((await sendMessage({ ...fromShop, body: "hi" }, deps)).ok, true);
  await done();
  assert.equal(messages().length, 1);
  state.mailFails = false;
  await changeStatus("c1", "preview", audit, deps);
  await done();
  assert.equal(sent.mails.length, 1);
});

test("a status change is audited with ids and status only", async () => {
  const { changeStatus } = await service();
  const { deps, sent, audit, order, done } = setup();
  assert.equal(await changeStatus("c1", "reopen", audit, deps), false);
  assert.equal(await changeStatus("c1", "preview", audit, deps), true);
  assert.equal(order().status, "PREVIEW");
  assert.equal(await changeStatus("c1", "preview", audit, deps), false);
  assert.equal(await changeStatus("c1", "reopen", audit, deps), true);
  assert.equal(order().status, "IN_PROGRESS");
  await done();
  assert.equal(sent.mails.length, 1);
  assert.deepEqual(sent.audits[0], {
    action: "custom_order.preview_ready",
    targetType: "customOrder",
    targetId: "c1",
    before: { status: "IN_PROGRESS" },
    after: { status: "PREVIEW" },
  });
  assert.equal(sent.audits.length, 2);
});

test("a locked order gets no preview", async () => {
  const { changeStatus } = await service();
  const { deps, audit } = setup({ order: { ...paid, status: "REFUNDED" } });
  assert.equal(await changeStatus("c1", "preview", audit, deps), false);
});

test("only the owner approves, and only a preview", async () => {
  const { approvePreview } = await service();
  const { deps, order } = setup({ status: "PREVIEW" });
  assert.equal(await approvePreview("c1", "u2", deps), false);
  assert.equal(await approvePreview("c1", undefined, deps), false);
  assert.equal(await approvePreview("c1", "u1", deps), true);
  assert.equal(order().status, "APPROVED");
  assert.equal(await approvePreview("c1", "u1", deps), false);
});

test("reading does not swallow a message that was not shown", async () => {
  const { markSeen } = await service();
  const unseen = { id: "m2", customOrderId: "c1", author: "SHOP", createdAt: later };
  const { deps, order } = setup({ lastMessageAt: later }, [unseen]);
  await markSeen("c1", "CUSTOMER", earlier.toISOString(), deps, "u1");
  assert.deepEqual(order().customerReadAt, earlier);
  await markSeen("c1", "CUSTOMER", later.toISOString(), deps, "u1");
  assert.ok(order().customerReadAt > later);
  order().customerReadAt = null;
  await markSeen("c1", "CUSTOMER", later.toISOString(), deps, "u2");
  assert.equal(order().customerReadAt, null);
});

test("every admin entry point of custom orders is guarded", () => {
  const files = (root, name) =>
    readdirSync(new URL(root, import.meta.url), { recursive: true })
      .filter((file) => file.endsWith(name))
      .map((file) => readFileSync(new URL(`${root}${file}`, import.meta.url), "utf8"));
  const routes = files("../app/api/admin/custom/", "route.ts");
  assert.equal(routes.length, 6);
  for (const source of routes)
    assert.match(source, /export const (GET|POST) = adminRoute\(/);
  const pages = files("../app/admin/custom/", "page.tsx");
  assert.equal(pages.length, 2);
  for (const source of pages) assert.match(source, /await requireAdmin\(\)/);
});

test("the polling route answers its owner only and is never cached", () => {
  const source = readFileSync(
    new URL("../app/api/account/custom/[id]/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /no-store/);
  assert.match(source, /hasShopOrigin/);
  assert.match(source, /chatForCustomer\(/);
});

test("a custom message alerts the operator with a link only", async () => {
  const { alertMail, alertKey } = await import("../lib/notify-rules.ts");
  const mail = alertMail("custom-message", { customOrderId: "c1" }, "https://shop.example");
  assert.equal(mail.url, "https://shop.example/admin/custom/c1");
  assert.equal(alertKey("custom-message", { customOrderId: "c1" }), "notify:custom-message:c1:0");
});

test("the mail to the customer links the chat and holds no text of it", async () => {
  const { createElement } = await import("react");
  const { render } = await import("react-email");
  const { CustomNewsEmail } = await import("../emails/templates.tsx");
  const url = "https://shop.example/account/custom/c1";
  const html = await render(createElement(CustomNewsEmail, { url }));
  assert.ok(html.includes(`href="${url}"`));
});

test("each batch of unread messages has its own alert slot", async () => {
  const { sendMessage } = await service();
  const { alertKey } = await import("../lib/notify-rules.ts");
  const { deps, sent, order, messages } = setup();
  await sendMessage({ ...fromCustomer, body: "one" }, deps);
  // Read, and at once a new message: within the five minutes of the claim.
  const read = new Date(messages()[0].createdAt.getTime());
  order().shopReadAt = read;
  await new Promise((resolve) => setTimeout(resolve, 5));
  await sendMessage({ ...fromCustomer, body: "two" }, deps);
  assert.deepEqual(
    sent.alerts.map(({ kind, ...detail }) => alertKey(kind, detail)),
    ["notify:custom-message:c1:0", `notify:custom-message:c1:${read.getTime()}`],
  );
});
