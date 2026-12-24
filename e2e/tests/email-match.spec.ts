// An address belongs to one person: rows are found by the exact address,
// ignoring case. "_" and "%" are ordinary characters in it.
import { randomUUID } from "node:crypto";
import type { APIRequestContext, Page } from "@playwright/test";
import Stripe from "stripe";
import { baseURL, webhookSecret } from "../env.ts";
import {
  codeFor,
  confirmByCode,
  enterCode,
  signInAsAdmin,
  signUp,
} from "../support/auth";
import {
  createAdmin,
  createScene,
  db,
  newCustomer,
  unique,
} from "../support/database";
import { expect, test } from "../support/fixtures";
import { labels } from "../support/labels";
import { mailsTo, waitForMail } from "../support/standins";

/**
 * Two addresses that differ in one character only, and the first one as an old
 * row might hold it, in mixed case.
 */
function addresses() {
  const id = unique();
  return {
    mine: `a_b-${id}@example.test`,
    mineMixed: `A_B-${id.toUpperCase()}@Example.Test`,
    other: `axb-${id}@example.test`,
  };
}

const createUser = (email: string) =>
  db.user.create({
    data: { id: randomUUID(), name: "Customer", email, emailVerified: true },
  });

function createOrder(
  scene: { slug: string },
  email: string,
  data: { userId?: string; note?: string } = {},
) {
  return db.order.create({
    data: {
      ...data,
      email,
      stripeSessionId: `cs_test_${unique()}`,
      status: "PAID",
      total: 450,
      consentAt: new Date(),
      items: {
        create: { scene: scene.slug, package: "komplett", price: 450 },
      },
    },
  });
}

const userIdOf = async (id: string) =>
  (await db.order.findUniqueOrThrow({ where: { id } })).userId;

test("confirming an address links only its own guest orders", async ({
  page,
}) => {
  const scene = await createScene();
  const { mine, mineMixed, other } = addresses();
  const own = await createOrder(scene, mineMixed);
  const foreign = await createOrder(scene, other);
  const customer = { ...newCustomer(), email: mine };

  await signUp(page, customer);
  // Nothing is linked before the mailbox is proven.
  await enterCode(page, "000000" === (await codeFor(mine)) ? "000001" : "000000");
  await expect(page.getByRole("alert").filter({ hasText: labels.wrongCode })).toBeVisible();
  expect(await userIdOf(own.id)).toBeNull();
  await confirmByCode(page, customer);

  const user = await db.user.findUniqueOrThrow({ where: { email: mine } });
  await expect.poll(() => userIdOf(own.id)).toBe(user.id);
  expect(await userIdOf(foreign.id)).toBeNull();
});

/** A paid checkout as Stripe reports it; returns the stored order. */
async function pay(
  request: APIRequestContext,
  scene: { slug: string; price: number },
  email: string,
) {
  const id = `cs_test_${unique()}`;
  const payload = JSON.stringify({
    id: `evt_${unique()}`,
    object: "event",
    type: "checkout.session.completed",
    livemode: false,
    data: {
      object: {
        id,
        object: "checkout.session",
        mode: "payment",
        payment_status: "paid",
        currency: "eur",
        amount_total: scene.price,
        payment_intent: `pi_${unique()}`,
        customer_details: { email, address: { country: "DE" } },
        metadata: {
          source: "ascii-shop-v1",
          consent_at: new Date().toISOString(),
          item_0: JSON.stringify([scene.slug, "komplett", scene.price]),
        },
      },
    },
  });
  const response = await request.post("/api/webhooks/stripe", {
    headers: {
      "content-type": "application/json",
      "stripe-signature": Stripe.webhooks.generateTestHeaderString({
        payload,
        secret: webhookSecret,
      }),
    },
    data: payload,
  });
  expect(response.status()).toBe(204);
  return db.order.findUniqueOrThrow({ where: { stripeSessionId: id } });
}

test("a new order goes to the account of exactly its address", async ({
  request,
}) => {
  const scene = await createScene();
  const { mine, mineMixed, other } = addresses();
  await createUser(other);

  expect((await pay(request, scene, mine)).userId).toBeNull();

  const account = await createUser(mineMixed);
  expect((await pay(request, scene, mine)).userId).toBe(account.id);
});

/**
 * A customer with one guest order, and someone else with a guest order whose
 * address differs in one character. Each order has its mail and download log.
 */
async function neighbours() {
  const scene = await createScene();
  const { mine, mineMixed, other } = addresses();
  const user = await createUser(mine);

  async function records(email: string) {
    const order = await createOrder(scene, email, { note: "Called about it" });
    const mail = await db.emailLog.create({
      data: { kind: "order", to: email, status: "sent" },
    });
    const download = await db.downloadEvent.create({
      data: {
        orderId: order.id,
        file: `${scene.slug}/still.png`,
        ipHash: unique(),
        result: "redirected",
      },
    });
    const verification = await db.verification.create({
      data: {
        id: randomUUID(),
        identifier: email,
        value: unique(),
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    return { order, mail, download, verification };
  }

  return { user, own: await records(mineMixed), foreign: await records(other) };
}

async function adminPage(page: Page) {
  await signInAsAdmin(page, await createAdmin());
  return page.request;
}

test("the data export holds only the customer's own records", async ({
  page,
}) => {
  const { user, own } = await neighbours();
  const admin = await adminPage(page);

  const response = await admin.get(`/api/admin/customers/${user.id}/export`);
  expect(response.status()).toBe(200);
  const data = await response.json();

  expect(data.orders.map((order: { id: string }) => order.id)).toEqual([
    own.order.id,
  ]);
  expect(data.emails).toHaveLength(1);
  expect(
    data.downloads.map((event: { orderId: string }) => event.orderId),
  ).toEqual([own.order.id]);
});

test("anonymizing rewrites only the customer's own records", async ({
  page,
}) => {
  const { user, own, foreign } = await neighbours();
  const admin = await adminPage(page);

  const response = await admin.post(
    `/api/admin/customers/${user.id}/anonymize`,
    { headers: { origin: baseURL }, data: { confirm: user.email } },
  );
  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({
    ordersAnonymized: 1,
    mailLogsAnonymized: 1,
    downloadIpsCleared: 1,
  });

  const read = async (records: typeof own) => ({
    order: await db.order.findUniqueOrThrow({
      where: { id: records.order.id },
    }),
    mail: await db.emailLog.findUniqueOrThrow({
      where: { id: records.mail.id },
    }),
    download: await db.downloadEvent.findUniqueOrThrow({
      where: { id: records.download.id },
    }),
    verifications: await db.verification.count({
      where: { id: records.verification.id },
    }),
  });

  const replacement = `deleted-${user.id}@anonymized.invalid`;
  expect(await read(own)).toMatchObject({
    order: { email: replacement, note: null },
    mail: { to: replacement },
    download: { ipHash: null },
    verifications: 0,
  });
  expect(await read(foreign)).toMatchObject({
    order: { email: foreign.order.email, note: foreign.order.note },
    mail: { to: foreign.mail.to },
    download: { ipHash: foreign.download.ipHash },
    verifications: 1,
  });
});

test("new download links need the exact address of the order", async ({
  request,
}) => {
  const scene = await createScene();
  const { mine, other } = addresses();
  const foreign = await createOrder(scene, other);
  const own = await createOrder(scene, mine);
  const ask = async (orderId: string, email: string) => {
    const response = await request.post("/api/orders/resend-links", {
      headers: { origin: baseURL },
      data: { orderId, email },
    });
    expect(response.status()).toBe(202);
  };

  await ask(foreign.id, mine);
  // Sent after the first request, so its mail has had its time by then.
  await ask(own.id, mine.toUpperCase());
  await waitForMail(mine, "New download links for your order");

  expect(await mailsTo(other)).toHaveLength(0);
  expect(await db.emailLog.count({ where: { orderId: foreign.id } })).toBe(0);
});
