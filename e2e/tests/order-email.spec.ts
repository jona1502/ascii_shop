// The admin corrects a mistyped address: the buyer gets the full confirmation,
// and whoever got the first mail can no longer download.
import Stripe from "stripe";
import type { APIRequestContext } from "@playwright/test";
import { baseURL, webhookSecret } from "../env.ts";
import { signInAsAdmin } from "../support/auth";
import { createAdmin, createScene, db, unique } from "../support/database";
import { expect, test } from "../support/fixtures";
import { downloadLinks } from "../support/downloads";
import { linksIn, mailsTo, waitForMail } from "../support/standins";

const subject = "Order confirmation and downloads";
const consent = `Invented consent ${unique()}`;

/** A paid checkout as Stripe reports it; `send` can be repeated. */
function payment(
  request: APIRequestContext,
  scene: { slug: string; price: number },
  email: string,
) {
  const id = `cs_test_${unique()}`;
  // A new event each time: the shop skips one that it knows already.
  const event = () => JSON.stringify({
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
        payment_intent: `pi_${id}`,
        customer_details: { email, address: { country: "DE" } },
        metadata: {
          source: "ascii-shop-v1",
          consent_at: new Date().toISOString(),
          consent_text: consent,
          item_0: JSON.stringify([scene.slug, "komplett", scene.price]),
        },
      },
    },
  });
  const send = async () => {
    const payload = event();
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
  };
  const order = () =>
    db.order.findUniqueOrThrow({ where: { stripeSessionId: id } });
  return { send, order };
}

test("a mistyped address is corrected and the buyer gets the downloads", async ({
  page,
  request,
}) => {
  const scene = await createScene();
  const wrong = `wrong-${unique()}@example.test`;
  const right = `right-${unique()}@example.test`;
  const paid = payment(request, scene, wrong);
  await paid.send();
  const [oldLink] = downloadLinks(linksIn(await waitForMail(wrong, subject)));
  const order = await paid.order();

  await signInAsAdmin(page, await createAdmin());
  await page.goto(`/admin/orders/${order.id}`);
  await page.getByRole("button", { name: "Change email…" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Change and send" });
  await dialog.getByLabel("New email address").fill(right.toUpperCase());
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("checkbox").check();
  await confirm.click();
  await expect(
    page.getByText("Email address changed and order email sent."),
  ).toBeVisible();

  const mail = await waitForMail(right, subject);
  expect(mail.text).toContain(consent);
  const [newLink] = downloadLinks(linksIn(mail));
  const open = async (link: string) =>
    (await request.get(link, { maxRedirects: 0 })).headers().location ?? "";
  expect(await open(oldLink)).toContain("/download/unavailable");
  expect(await open(newLink)).toContain("r2.cloudflarestorage.com");

  // Another event for the same payment must not bring the old address back.
  await paid.send();
  const after = await paid.order();
  expect(after.email).toBe(right);
  expect(after.mailedAt).not.toBeNull();
  expect(await mailsTo(wrong)).toHaveLength(1);
  expect(await mailsTo(right)).toHaveLength(1);

  // The audit log outlives an anonymized customer, so it holds no address.
  const audit = await db.auditLog.findMany({ where: { targetId: order.id } });
  expect(audit.map(({ action }) => action).sort()).toEqual([
    "order.change_email",
    "order.change_email_mail",
  ]);
  const values = audit.map(({ before, after }) => [before, after]);
  expect(JSON.stringify(values)).not.toContain("@");
});

test("two corrections at once leave one address with working links", async ({ page, request }) => {
  const scene = await createScene();
  const paid = payment(request, scene, `wrong-${unique()}@example.test`);
  await paid.send();
  const { id } = await paid.order();
  await signInAsAdmin(page, await createAdmin());

  const targets = [1, 2].map(() => `right-${unique()}@example.test`);
  const results = await Promise.all(
    targets.map(async (email) => {
      const response = await page.request.post(`/api/admin/orders/${id}/email`, {
        headers: { origin: baseURL },
        data: { email, confirmed: true },
      });
      return response.status();
    }),
  );
  // Both can succeed one after the other, then the later address holds.
  expect(results).toContain(200);
  const { email } = await paid.order();
  expect(targets).toContain(email);
  const last = await waitForMail(email, subject);
  const live = await db.downloadLink.findMany({
    where: { orderItem: { orderId: id }, revokedAt: null },
  });
  const links = downloadLinks(linksIn(last));
  expect(links.length).toBeGreaterThan(0);
  for (const link of links)
    expect(live.some((row) => link.includes(row.id))).toBe(true);
});

test("an order of an account and a guest without admin rights are refused", async ({
  page,
  request,
}) => {
  const scene = await createScene();
  const email = `owner-${unique()}@example.test`;
  const owner = await db.user.create({
    data: { id: unique(), name: "Customer", email, emailVerified: true },
  });
  const paid = payment(request, scene, email);
  await paid.send();
  const { id, userId } = await paid.order();
  expect(userId).toBe(owner.id);

  const change = {
    headers: { origin: baseURL },
    data: { email: `right-${unique()}@example.test`, confirmed: true },
  };
  const path = `/api/admin/orders/${id}/email`;
  expect((await request.post(path, change)).ok()).toBe(false);
  await signInAsAdmin(page, await createAdmin());
  expect((await page.request.post(path, change)).status()).toBe(409);
  expect((await paid.order()).email).toBe(email);
});
