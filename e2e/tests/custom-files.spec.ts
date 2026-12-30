import sharp from "sharp";
import { signIn, signInAsAdmin } from "../support/auth";
import { createCustomer, createCustomOrder } from "../support/custom";
import { createAdmin, db } from "../support/database";
import { expect, test } from "../support/fixtures";

const picture = async (name: string) => ({
  name,
  mimeType: "image/jpeg",
  buffer: await sharp({
    create: { width: 64, height: 48, channels: 3, background: "#246" },
  })
    .jpeg()
    .withExif({
      IFD0: { Make: "Secretcam" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "53/1 33/1 0/1" },
    })
    .toBuffer(),
});

/** Only the start of an MP4: enough for the check of the server. */
const video = {
  name: "preview.mp4",
  mimeType: "video/mp4",
  buffer: Buffer.concat([
    Buffer.from([0, 0, 0, 24]),
    Buffer.from("ftypisom"),
    Buffer.alloc(64),
  ]),
};

test("customer and shop exchange pictures and a video", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const customer = await createCustomer();
  const { id } = await createCustomOrder(customer);
  const admin = await createAdmin();

  const context = await browser.newContext();
  const own = await context.newPage();
  await signIn(own, customer);
  await own.goto(`/account/custom/${id}`);
  const choose = own.getByLabel("Add pictures");

  await choose.setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("no picture"),
  });
  await expect(own.getByText("File 1: only JPEG, PNG and WebP")).toBeVisible();

  await choose.setInputFiles([
    await picture("my-street-12.jpg"),
    await picture("second.jpg"),
  ]);
  const selected = own.getByRole("list", { name: "Selected files" });
  await expect(selected.getByRole("img")).toHaveCount(2);
  await own.getByRole("button", { name: "Remove file 2" }).click();
  await expect(selected.getByRole("img")).toHaveCount(1);
  await own.getByRole("button", { name: "Send message" }).click();
  await expect(own.getByText("Message sent.")).toBeVisible();
  await expect(selected).toHaveCount(0);

  const sent = own.getByRole("img", { name: "Picture 1 of 1 from you" });
  await expect(sent).toBeVisible();
  await expect
    .poll(() => sent.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(64);
  const url = (await sent.getAttribute("src"))!;

  const file = await own.request.get(url);
  expect(file.status()).toBe(200);
  expect(file.headers()).toMatchObject({
    "content-type": "image/jpeg",
    "content-disposition": 'inline; filename="picture-1.jpg"',
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
  });
  expect((await file.body()).includes("Secretcam")).toBe(false);

  await signInAsAdmin(page, admin);
  await page.goto(`/admin/custom/${id}`);
  const theirs = page.getByRole("img", { name: "Picture 1 of 1 from Customer" });
  await expect(theirs).toBeVisible();
  expect((await page.request.get(url)).status()).toBe(200);

  await page
    .getByLabel("Add pictures or videos")
    .setInputFiles([await picture("draft.jpg"), video]);
  await page.getByRole("button", { name: "Send reply" }).click();
  await expect(page.getByText("Reply sent.")).toBeVisible();

  await own.reload();
  const clip = own.locator('video[aria-label="Video 2 of 2 from ascii_shop"]');
  await expect(clip).toHaveAttribute("controls", "");
  await expect(clip).not.toHaveAttribute("autoplay");
  const part = await own.request.get((await clip.getAttribute("src"))!, {
    headers: { range: "bytes=4-7" },
  });
  expect(part.status()).toBe(206);
  expect((await part.body()).toString()).toBe("ftyp");
  expect(await db.pendingFile.count()).toBe(0);

  // Foreign accounts and guests learn nothing.
  const other = await createCustomer();
  const strange = await (await browser.newContext()).newPage();
  expect((await strange.request.get(url)).status()).toBe(404);
  await signIn(strange, other);
  for (const target of [url, "/api/custom/files/unknown"]) {
    const answer = await strange.request.get(target);
    expect(answer.status()).toBe(404);
    expect(await answer.text()).toBe("Not found.");
  }
  const upload = await strange.request.post(
    `/api/account/custom/${id}/message`,
    {
      headers: { origin: new URL(strange.url()).origin },
      multipart: { body: "", file: await picture("x.jpg") },
    },
  );
  expect(upload.status()).toBe(404);

  // Without JavaScript there is no file field, text still goes.
  const plain = await (
    await browser.newContext({
      javaScriptEnabled: false,
      storageState: await context.storageState(),
    })
  ).newPage();
  await plain.goto(`/account/custom/${id}`);
  await expect(plain.locator('input[type="file"]')).toHaveCount(0);
  await plain.getByLabel("Your message").fill("Still works");
  await plain.getByRole("button", { name: "Send message" }).click();
  await expect(plain.getByText("Still works")).toBeVisible();
});
