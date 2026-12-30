// The finished wallpaper goes through the chat: files of the shop are uploaded
// straight to the storage and arrive unchanged, under their own names.
import test from "node:test";
import assert from "node:assert/strict";
import "./helpers/tsx.mjs";
import { fakeDb } from "./helpers/fake-db.mjs";

const rules = () => import("../lib/custom-file-rules.ts");
const service = () => import("../lib/custom-files.ts");

const MB = 1024 * 1024;
const starts = {
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  "video/mp4": [0, 0, 0, 24, ...Buffer.from("ftypisom")],
  "application/zip": [0x50, 0x4b, 0x03, 0x04],
};
const content = (type) => Buffer.concat([Buffer.from(starts[type]), Buffer.alloc(32, 7)]);

function setup() {
  const fake = fakeDb({
    customOrder: [
      {
        id: "c1",
        userId: "u1",
        status: "IN_PROGRESS",
        description: "My street",
        orderId: "o1",
        order: { status: "PAID" },
        customerReadAt: null,
        shopReadAt: null,
      },
    ],
  });
  const bucket = new Map();
  const deps = {
    db: fake.db,
    withinUploadLimit: async () => true,
    put: async () => assert.fail("the server must not rewrite a file"),
    remove: async (key) => (bucket.delete(key), true),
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
      const { sendMessage } = await import("../lib/custom-chat.ts");
      return sendMessage(input, { db: fake.db, later: () => {} });
    },
  };
  /** Presigns and uploads like the browser does. */
  async function upload(name, data, type) {
    const { presignFile } = await service();
    const result = await presignFile("c1", name, data.length, deps);
    assert.equal(result.ok, true, result.error);
    bucket.set(`custom-orders/c1/${result.upload}`, { data, type: type ?? result.type });
    return { upload: result.upload, name };
  }
  const send = async (uploads, body = "") => {
    const { sendFiles } = await service();
    return sendFiles({ customOrderId: "c1", author: "SHOP", body, uploads }, deps);
  };
  return {
    deps,
    bucket,
    upload,
    send,
    files: () => fake.table("customAttachment"),
  };
}

test("types and sizes of each side", { todo: true }, async () => {
  const { selectionError, typeOfName } = await rules();
  for (const [name, type] of [
    ["a.PNG", "image/png"],
    ["a.jpeg", "image/jpeg"],
    ["a.jpg", "image/jpeg"],
    ["a.webp", "image/webp"],
    ["a.mp4", "video/mp4"],
    ["pack.zip", "application/zip"],
    ["a.svg", null],
    ["a.html", null],
    ["png", null],
  ])
    assert.equal(typeOfName(name), type, name);
  const zip = { type: "application/zip", size: 500 * MB };
  assert.equal(selectionError([zip], "SHOP"), null);
  assert.ok(selectionError([{ ...zip, size: 500 * MB + 1 }], "SHOP"));
  assert.equal(selectionError(Array(12).fill(zip), "SHOP"), null);
  assert.ok(selectionError(Array(13).fill(zip), "SHOP"));
  assert.ok(selectionError([{ ...zip, size: 1 }], "CUSTOMER"));
});

test("a file name is made safe and keeps its ending", { todo: true }, async () => {
  const { safeFileName, contentDisposition } = await rules();
  const png = (name) => safeFileName(name, "image/png");
  assert.equal(png("Hamburg 4K (night).png"), "Hamburg 4K (night).png");
  assert.equal(png('..\\..//x";\r\n\u202e.png'), "x.png");
  assert.equal(png(".png"), "file.png");
  assert.equal(png("trick.html"), "trick.html.png");
  assert.equal(safeFileName("a.JPEG", "image/jpeg"), "a.JPEG");
  assert.equal(png(`${"x".repeat(300)}.png`).length, 104);
  assert.equal(
    contentDisposition("attachment", "Köln's.png"),
    "attachment; filename=\"K_ln's.png\"; filename*=UTF-8''K%C3%B6ln%27s.png",
  );
  assert.equal(contentDisposition("inline", "a.png"), 'inline; filename="a.png"');
});

test("files of the shop are attached unchanged, under their names", { todo: true }, async () => {
  const shop = setup();
  const files = [
    ["Harbour 4K.png", "image/png"],
    ["Harbour.mp4", "video/mp4"],
    ["all sizes.zip", "application/zip"],
  ];
  const uploads = [];
  for (const [name, type] of files)
    uploads.push(await shop.upload(name, content(type)));
  assert.deepEqual(await shop.send(uploads), { ok: true });
  assert.deepEqual(
    shop.files().map(({ name, contentType, size }) => [name, contentType, size]),
    files.map(([name, type]) => [name, type, content(type).length]),
  );
  for (const [index, [, type]] of files.entries())
    assert.deepEqual(shop.bucket.get(shop.files()[index].key).data, content(type));
});

test("a file that is not what it claims is not attached", { todo: true }, async () => {
  const { presignFile } = await service();
  for (const [name, data, type] of [
    ["a.png", Buffer.from("<html>")],
    ["a.zip", content("image/png")],
    ["a.png", content("image/png"), "text/html"],
    ["a.png", Buffer.alloc(0)],
  ]) {
    const shop = setup();
    const good = await shop.upload("good.png", content("image/png"));
    const bad = await shop.upload(name, data.length ? data : content("image/png"), type);
    if (!data.length)
      shop.bucket.get(`custom-orders/c1/${bad.upload}`).data = data;
    assert.equal((await shop.send([good, bad])).ok, false, name);
    assert.equal(shop.files().length, 0);
    assert.equal(shop.bucket.size, 0);
  }
  const shop = setup();
  assert.equal((await shop.send([{ upload: "../x.png", name: "x.png" }])).ok, false);
  const once = await shop.upload("a.png", content("image/png"));
  assert.equal((await shop.send([once, once])).ok, false);
  for (const [name, size] of [["a.exe", 1], ["a.png", 500 * MB + 1], ["a.png", 0], ["a.png", "1"]])
    assert.equal((await presignFile("c1", name, size, shop.deps)).ok, false);
  assert.equal((await presignFile("nope", "a.png", 1, shop.deps)).ok, false);
});
