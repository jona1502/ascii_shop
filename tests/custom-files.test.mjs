import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

const rules = () => import("../lib/custom-file-rules.ts");
const image = () => import("../lib/custom-image.ts");
const service = () => import("../lib/custom-files.ts");
const chat = () => import("../lib/custom-chat.ts");

const MB = 1024 * 1024;
const mp4 = () =>
  Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(12)]);

/** A real JPEG with a location and turned by the camera: 8 wide, 4 high. */
const photo = () =>
  sharp({ create: { width: 8, height: 4, channels: 3, background: "#c00" } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .withExifMerge({
      IFD0: { Make: "Secretcam" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "53/1 33/1 0/1" },
    })
    .toBuffer();

const file = (bytes) => ({
  size: bytes.length,
  bytes: async () => new Uint8Array(bytes),
});

const paid = { status: "PAID" };
const order = (extra) => ({
  id: "c1",
  userId: "u1",
  status: "IN_PROGRESS",
  orderId: "o1",
  order: paid,
  customerReadAt: null,
  shopReadAt: null,
  ...extra,
});

/** The service around a database and a bucket in memory. */
function setup(extra, tables = {}) {
  const fake = fakeDb({ customOrder: [order(extra)], ...tables });
  const bucket = new Map();
  const state = { putFails: 0, removeFails: false, sendFails: false, uploads: 100 };
  const alerts = [];
  const chatDeps = {
    db: fake.db,
    withinLimit: async () => true,
    claim: async () => true,
    release: async () => {},
    mail: async () => {},
    notify: (kind) => alerts.push(kind),
    later: () => {},
  };
  const deps = {
    db: fake.db,
    withinUploadLimit: async () => state.uploads-- > 0,
    put: async (key, data, type) => {
      if (state.putFails && --state.putFails === 0) return false;
      bucket.set(key, { data: Buffer.from(data), type });
      return true;
    },
    remove: async (key) => !state.removeFails && (bucket.delete(key), true),
    head: async (key) =>
      bucket.has(key)
        ? {
            state: "present",
            size: bucket.get(key).data.length,
            contentType: bucket.get(key).type,
          }
        : { state: "missing" },
    start: async (key, length) => bucket.get(key)?.data.subarray(0, length) ?? null,
    presign: async (key, type, size) => `https://storage.test/${key}?${type}&${size}`,
    send: async (input) => {
      if (state.sendFails) throw new Error("database down");
      return (await chat()).sendMessage(input, chatDeps);
    },
  };
  return {
    fake,
    deps,
    bucket,
    state,
    alerts,
    files: () => fake.table("customAttachment"),
    messages: () => fake.table("customMessage"),
    pending: () => fake.table("pendingFile"),
  };
}

const customer = { customOrderId: "c1", author: "CUSTOMER", userId: "u1" };
const shop = { customOrderId: "c1", author: "SHOP" };

test("the type is read from the content", { todo: true }, async () => {
  const { sniffType } = await rules();
  assert.equal(sniffType(new Uint8Array(await photo())), "image/jpeg");
  const png = await sharp(await photo()).png().toBuffer();
  assert.equal(sniffType(new Uint8Array(png)), "image/png");
  const webp = await sharp(await photo()).webp().toBuffer();
  assert.equal(sniffType(new Uint8Array(webp)), "image/webp");
  assert.equal(sniffType(new Uint8Array(mp4())), "video/mp4");
  for (const other of ["<svg xmlns='x'/>", "GIF89a......", "<!doctype html>", ""])
    assert.equal(sniffType(new TextEncoder().encode(other)), null);
});

test("count, type and size are limited per author", { todo: true }, async () => {
  const { selectionError } = await rules();
  const jpg = { type: "image/jpeg", size: 1 };
  assert.equal(selectionError([jpg, jpg, jpg, jpg], "CUSTOMER"), null);
  assert.match(selectionError([jpg, jpg, jpg, jpg, jpg], "CUSTOMER"), /4/);
  const video = { type: "video/mp4", size: 50 * MB };
  assert.ok(selectionError([video], "CUSTOMER"));
  assert.equal(selectionError([video], "SHOP"), null);
  assert.ok(selectionError([{ ...video, size: 50 * MB + 1 }], "SHOP"));
  assert.ok(selectionError([{ ...jpg, size: 10 * MB + 1 }], "SHOP"));
  assert.ok(selectionError([{ ...jpg, size: 0 }], "SHOP"));
});

test("a body is read only up to its limit", { todo: true }, async () => {
  const { readLimited } = await rules();
  let pulled = 0;
  const endless = () =>
    new Request("http://shop.test", {
      method: "POST",
      duplex: "half",
      body: new ReadableStream({
        pull: (controller) => {
          pulled += 1;
          controller.enqueue(new Uint8Array(1000));
        },
      }),
    });
  assert.equal(await readLimited(endless(), 5000), null);
  assert.ok(pulled < 20);
  const small = new Request("http://shop.test", { method: "POST", body: "abc" });
  assert.equal((await readLimited(small, 5000)).length, 3);
});

test("a picture is re-encoded, turned and without metadata", { todo: true }, async () => {
  const { reencode } = await image();
  const input = await photo();
  const before = await sharp(input).metadata();
  assert.equal(before.orientation, 6);
  assert.ok(before.exif.includes("Secretcam"));
  const output = await reencode(new Uint8Array(input), "image/jpeg");
  const after = await sharp(output).metadata();
  assert.equal(after.format, "jpeg");
  assert.equal(after.exif, undefined);
  assert.equal(after.xmp, undefined);
  assert.equal(after.orientation, undefined);
  assert.deepEqual([after.width, after.height], [4, 8]);
  assert.equal(output.includes("Secretcam"), false);
});

test("a decompression bomb or a broken file is refused", { todo: true }, async () => {
  const { reencode } = await image();
  const bomb = await sharp({
    create: { width: 8000, height: 8000, channels: 3, background: "#000" },
    limitInputPixels: false,
  })
    .png()
    .toBuffer();
  await assert.rejects(reencode(new Uint8Array(bomb), "image/png"));
  const broken = (await photo()).subarray(0, 100);
  await assert.rejects(reencode(new Uint8Array(broken), "image/jpeg"));
});

test("pictures and text arrive as one message with one alert", { todo: true }, async () => {
  const { sendFiles } = await service();
  const { deps, bucket, files, messages, pending, alerts } = setup();
  const picture = await photo();
  const result = await sendFiles(
    { ...customer, body: "Like this", pictures: [file(picture), file(picture)] },
    deps,
  );
  assert.deepEqual(result, { ok: true });
  assert.equal(messages().length, 1);
  assert.equal(messages()[0].body, "Like this");
  assert.equal(files().length, 2);
  assert.deepEqual(files().map((row) => row.name), ["picture-1.jpg", "picture-2.jpg"]);
  for (const row of files()) {
    assert.match(row.key, /^custom-orders\/c1\/[0-9a-f-]{36}\.jpg$/);
    assert.equal(row.size, bucket.get(row.key).data.length);
    assert.equal(bucket.get(row.key).data.includes("Secretcam"), false);
  }
  assert.equal(pending().length, 0);
  assert.deepEqual(alerts, ["custom-message"]);
  // Pictures alone are a message too.
  assert.equal((await sendFiles({ ...customer, body: "", pictures: [file(picture)] }, deps)).ok, true);
  assert.equal(messages()[1].body, "");
});

test("only the owner of an unlocked order uploads, within the limits", { todo: true }, async () => {
  const { sendFiles } = await service();
  const pictures = [file(await photo())];
  const refused = async (input, extra, change) => {
    const context = setup(extra);
    change?.(context.state);
    const result = await sendFiles({ ...customer, body: "", pictures, ...input }, context.deps);
    assert.equal(result.ok, false);
    assert.equal(context.bucket.size, 0);
    assert.equal(context.messages().length, 0);
    return result;
  };
  const foreign = await refused({ userId: "u2" });
  assert.deepEqual(await refused({ customOrderId: "nope" }), foreign);
  await refused({ userId: undefined });
  await refused({}, { order: { status: "REFUNDED" } });
  await refused({}, { order: { status: "DISPUTED" } });
  await refused({}, { status: "DRAFT" });
  await refused({}, {}, (state) => (state.uploads = 0));
  await refused({ pictures: Array(5).fill(pictures[0]) });
  await refused({ pictures: [file(Buffer.from("<svg/>"))] });
  await refused({ pictures: [file(mp4())] });
  await refused({ videos: ["00000000-0000-0000-0000-000000000000.mp4"] });
  await refused({ pictures: [] });
});

test("a failed send leaves no object and no message", { todo: true }, async () => {
  const { sendFiles } = await service();
  const picture = file(await photo());
  for (const fail of [
    (state) => (state.putFails = 2),
    (state) => (state.sendFails = true),
  ]) {
    const { deps, bucket, state, files, messages, pending } = setup();
    fail(state);
    const result = await sendFiles(
      { ...customer, body: "hi", pictures: [picture, picture] },
      deps,
    );
    assert.equal(result.ok, false);
    assert.equal(bucket.size, 0);
    assert.equal(files().length + messages().length + pending().length, 0);
  }
});

test("a video is attached only after the stored object was checked", { todo: true }, async () => {
  const { presignVideo, sendFiles } = await service();
  const { deps, bucket, files } = setup();
  assert.equal((await presignVideo("c1", 50 * MB + 1, deps)).ok, false);
  assert.equal((await presignVideo("nope", 10, deps)).ok, false);
  const upload = await presignVideo("c1", mp4().length, deps);
  assert.equal(upload.ok, true);
  const key = `custom-orders/c1/${upload.name}`;
  const send = () => sendFiles({ ...shop, body: "", videos: [upload.name] }, deps);
  // Never uploaded.
  assert.equal((await send()).ok, false);
  // Something else than a video.
  const again = await presignVideo("c1", 6, deps);
  bucket.set(`custom-orders/c1/${again.name}`, { data: Buffer.from("<html>"), type: "video/mp4" });
  assert.equal((await sendFiles({ ...shop, body: "", videos: [again.name] }, deps)).ok, false);
  assert.equal(bucket.size, 0);
  const good = await presignVideo("c1", mp4().length, deps);
  bucket.set(`custom-orders/c1/${good.name}`, { data: mp4(), type: "video/mp4" });
  assert.equal((await sendFiles({ ...shop, body: "", videos: [good.name] }, deps)).ok, true);
  assert.equal(files()[0].contentType, "video/mp4");
  assert.equal(files()[0].name, "video-1.mp4");
  assert.equal(bucket.has(key), false);
});

test("uploads never sent and failed deletions are swept after a day", { todo: true }, async () => {
  const { sweepFiles } = await service();
  const now = new Date("2026-12-30T12:00:00Z");
  const { deps, bucket, state, pending } = setup({}, {
    pendingFile: [
      { key: "old", createdAt: new Date("2026-12-29T11:00:00Z") },
      { key: "new", createdAt: new Date("2026-12-30T11:00:00Z") },
      { key: "attached", createdAt: new Date(0) },
    ],
    customAttachment: [{ id: "a1", key: "attached" }],
  });
  for (const key of ["old", "new", "attached"]) bucket.set(key, {});
  state.removeFails = true;
  assert.deepEqual(await sweepFiles(now, deps), { deleted: 0, failed: 1 });
  assert.equal(pending().some((row) => row.key === "old"), true);
  state.removeFails = false;
  assert.deepEqual(await sweepFiles(now, deps), { deleted: 1, failed: 0 });
  assert.deepEqual([...bucket.keys()], ["new", "attached"]);
  assert.deepEqual(pending().map((row) => row.key), ["new"]);
});

test("deleting an account leaves its objects marked until they are gone", { todo: true }, async () => {
  const { eraseCustomOrders } = await import("../lib/custom-order-erase.ts");
  const { discardFiles } = await service();
  const key = "custom-orders/c1/a.jpg";
  const { deps, fake, bucket, state, pending } = setup({}, {
    customMessage: [{ id: "m1", customOrderId: "c1", body: "" }],
    customAttachment: [{ id: "a1", messageId: "m1", key }],
  });
  bucket.set(key, {});
  const { attachmentKeys } = await eraseCustomOrders(fake.db, { userId: "u1" });
  assert.deepEqual(pending().map((row) => row.key), [key]);
  state.removeFails = true;
  await discardFiles(attachmentKeys, deps);
  assert.equal(pending().length, 1);
  state.removeFails = false;
  await discardFiles(attachmentKeys, deps);
  assert.equal(pending().length + bucket.size, 0);
  for (const source of [
    readFileSync(new URL("../lib/auth.ts", import.meta.url), "utf8"),
    readFileSync(new URL("../app/api/admin/customers/[id]/anonymize/route.ts", import.meta.url), "utf8"),
  ])
    assert.match(source, /discardFiles\(attachmentKeys\)/);
});

test("only the owner and admins open an attachment", { todo: true }, async () => {
  const { findAttachment } = await service();
  const { deps } = setup({}, {
    customAttachment: [
      {
        id: "a1",
        key: "custom-orders/c1/a.jpg",
        name: "picture-1.jpg",
        contentType: "image/jpeg",
        message: { customOrder: { userId: "u1" } },
      },
    ],
  });
  const owner = { id: "u1", emailVerified: true };
  assert.equal((await findAttachment("a1", owner, deps)).key, "custom-orders/c1/a.jpg");
  assert.ok(await findAttachment("a1", { id: "x", role: "admin" }, deps));
  assert.equal(await findAttachment("a1", { id: "u2", emailVerified: true }, deps), null);
  assert.equal(await findAttachment("a1", { id: "u1", emailVerified: false }, deps), null);
  assert.equal(await findAttachment("a1", null, deps), null);
  assert.equal(await findAttachment("nope", owner, deps), null);
  assert.equal(await findAttachment(undefined, owner, deps), null);
});
