// From the order of a custom wallpaper to the download of its files, which
// both sides exchange in the chat.
import { readFile } from "node:fs/promises";
import type { APIRequestContext, Page } from "@playwright/test";
import sharp from "sharp";
import Stripe from "stripe";
import { webhookSecret } from "../env.ts";
import { confirmByCode, signIn, signInAsAdmin, signUp } from "../support/auth";
import { createCustomer } from "../support/custom";
import {
  createAdmin,
  db,
  newCustomer,
  setShopSettings,
  unique,
} from "../support/database";
import { expect, test } from "../support/fixtures";
import {
  checkoutRequestsOf,
  waitForMail,
  type CheckoutRequest,
} from "../support/standins";

/** Longer than one poll of the open chat. */
const polled = { timeout: 25_000 };

/** The webhook Stripe sends after the payment of this session. */
async function pay(
  request: APIRequestContext,
  { id, params }: CheckoutRequest,
  email: string,
) {
  const metadata = Object.fromEntries(
    Object.entries(params).flatMap(([key, value]) => {
      const name = /^metadata\[(.+)\]$/.exec(key)?.[1];
      return name ? [[name, value]] : [];
    }),
  );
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
        amount_total: 999,
        total_details: { amount_tax: 160 },
        payment_intent: `pi_${unique()}`,
        customer_details: { email, address: { country: "DE" } },
        metadata,
      },
    },
  });
  const response = await request.post("/api/webhooks/stripe", {
    headers: {
      "stripe-signature": new Stripe("sk_test_x").webhooks.generateTestHeaderString(
        { payload, secret: webhookSecret },
      ),
    },
    data: payload,
  });
  expect(response.status()).toBe(204);
}

/** A new customer who has ordered and paid a custom wallpaper. */
async function orderAndPay(page: Page, request: APIRequestContext) {
  await setShopSettings({ customOrders: true, customOrderLimit: 100 });
  const person = newCustomer();
  await page.goto("/custom");
  await signUp(page, person);
  await confirmByCode(page, person);
  await page.goto("/custom");
  const { id: userId } = await db.user.findUniqueOrThrow({
    where: { email: person.email },
  });
  await page.getByLabel("Kind of motif").selectOption("city");
  await page.getByLabel("Description").fill("Hamburg harbour at night");
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await page
    .getByRole("button", { name: "Order with obligation to pay · €9.99" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Checkout stand-in" }),
  ).toBeVisible();
  const [session] = await checkoutRequestsOf(userId);
  await pay(request, session, person.email);
  const { id, orderId } = await db.customOrder.findFirstOrThrow({
    where: { userId },
  });
  return { ...person, id, orderId: orderId! };
}

const picture = () =>
  sharp({ create: { width: 64, height: 48, channels: 3, background: "#246" } })
    .jpeg()
    .withExif({ IFD0: { Make: "Secretcam" } })
    .toBuffer();

test("files go both ways and the customer downloads the finished ones", async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  // The customer in an own context: the admin uploads to the storage, which
  // only the guarded context of `page` passes on.
  const context = await browser.newContext();
  const own = await context.newPage();
  await own.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.hostname === "checkout.stripe.com"
      ? route.fulfill({
          contentType: "text/html",
          body: "<!doctype html><h1>Checkout stand-in</h1>",
        })
      : route.continue();
  });
  const { id, email } = await orderAndPay(own, request);

  await own.goto(`/account/custom/${id}`);
  const attach = own.getByLabel("Attach files");
  await attach.setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("no picture"),
  });
  await expect(own.getByText("File 1: only JPEG, PNG and WebP")).toBeVisible();
  await attach.setInputFiles({
    name: "my-street-12.jpg",
    mimeType: "image/jpeg",
    buffer: await picture(),
  });
  await own.getByLabel("Your message").fill("With the cranes, please.");
  await own.getByRole("button", { name: "Send", exact: true }).click();
  await expect(own.getByText("Message sent.")).toBeVisible();
  const sent = own.getByRole("img", { name: "Picture 1 of 1 from you" });
  await expect
    .poll(() => sent.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(64);
  // Rebuilt by the server, under a neutral name.
  const stored = await own.request.get((await sent.getAttribute("src"))!);
  expect(stored.headers()["content-disposition"]).toBe(
    'inline; filename="picture-1.jpg"',
  );
  expect((await stored.body()).includes("Secretcam")).toBe(false);

  await signInAsAdmin(page, await createAdmin());
  await page.goto(`/admin/custom/${id}`);
  await expect(
    page.getByRole("img", { name: "Picture 1 of 1 from Customer" }),
  ).toBeVisible();

  // A PNG with metadata of its own, a video and an archive.
  const png = await sharp(await picture())
    .png()
    .withExif({ IFD0: { Copyright: "kept as it is" } })
    .toBuffer();
  const video = Buffer.concat([
    Buffer.from([0, 0, 0, 24]),
    Buffer.from("ftypisom"),
    Buffer.alloc(4096, 5),
  ]);
  const zip = Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(2048, 9)]);
  const files = [
    { name: "Hamburg 4K.png", mimeType: "image/png", buffer: png },
    { name: "Hamburg live.mp4", mimeType: "video/mp4", buffer: video },
    { name: "All sizes.zip", mimeType: "application/zip", buffer: zip },
  ];
  await page.getByLabel("Attach files").setInputFiles(files);
  await expect(
    page.getByRole("list", { name: "Selected files" }).getByRole("listitem"),
  ).toHaveCount(3);
  await page.getByLabel("Your reply").fill("Your files are ready.");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("Reply sent.")).toBeVisible();
  await waitForMail(email, "News about your custom wallpaper");
  expect(await db.pendingFile.count()).toBe(0);

  await own.reload();
  const messages = own.getByRole("list", { name: "Messages" });
  await expect(
    messages.getByRole("img", { name: "Picture 1 of 3 from ascii_shop" }),
  ).toBeVisible();
  await expect(
    own.locator('video[aria-label="Video 2 of 3 from ascii_shop"]'),
  ).toHaveAttribute("controls", "");
  await expect(messages.getByText("All sizes.zip")).toBeVisible();

  let zipAddress = "";
  for (const file of files) {
    const link = own.getByRole("link", { name: `Download ${file.name}` });
    const [download] = await Promise.all([
      own.waitForEvent("download"),
      link.click(),
    ]);
    expect(download.suggestedFilename()).toBe(file.name);
    expect((await readFile(await download.path())).equals(file.buffer)).toBe(true);
    zipAddress = (await link.getAttribute("href"))!;
  }
  const part = await own.request.get(zipAddress, {
    headers: { range: "bytes=0-1" },
  });
  expect(part.status()).toBe(206);
  expect((await part.body()).toString()).toBe("PK");

  // Done, and back again.
  await page.getByRole("button", { name: "Mark as done" }).click();
  await expect(own.getByText("This order is done.")).toBeVisible(polled);
  await page.getByRole("button", { name: "Reopen" }).click();
  await expect(own.getByText("This order is done.")).toHaveCount(0, polled);

  // Never a catalogue download, a library card or a product.
  await own.goto("/account");
  await expect(own.getByRole("article")).toHaveCount(0);
  expect((await own.request.get(`/product/custom_${id}`)).status()).toBe(404);
  expect(await db.downloadLink.count()).toBe(
    await db.downloadLink.count({
      where: { orderItem: { scene: { not: `custom_${id}` } } },
    }),
  );
  const added = await own.request.post("/api/cart", {
    headers: { origin: new URL(own.url()).origin },
    data: { scene: `custom_${id}`, package: "komplett" },
  });
  expect(added.ok()).toBe(false);

  // Foreign accounts and guests learn nothing.
  const other = await createCustomer();
  const strange = await (await browser.newContext()).newPage();
  expect((await strange.request.get(zipAddress)).status()).toBe(404);
  await signIn(strange, other);
  for (const target of [zipAddress, "/api/custom/files/unknown"]) {
    const answer = await strange.request.get(target);
    expect(answer.status()).toBe(404);
    expect(await answer.text()).toBe("Not found.");
  }
  expect((await strange.goto(`/account/custom/${id}`))?.status()).toBe(404);
  const upload = await strange.request.post(
    `/api/account/custom/${id}/message`,
    {
      headers: { origin: new URL(strange.url()).origin },
      multipart: {
        body: "",
        file: { name: "x.jpg", mimeType: "image/jpeg", buffer: await picture() },
      },
    },
  );
  expect(upload.status()).toBe(404);
  const presign = await strange.request.post(`/api/admin/custom/${id}/upload`, {
    headers: { origin: new URL(strange.url()).origin },
    data: { name: "x.png", size: 1 },
  });
  expect(presign.status()).toBe(403);
  await context.close();
});
