import test from "node:test";
import assert from "node:assert/strict";
import { isValidFileKey } from "../lib/catalog-import.ts";

const request = (change = {}) => ({
  slug: "aurora",
  key: "aurora-3840x2160.mp4",
  contentType: "video/mp4",
  size: 120 * 1024 * 1024,
  ...change,
});

test(
  "Only mp4 videos and png images are accepted, matching the file name",
  { todo: true },
  async () => {
    const { contentTypeForKey, allowedContentTypes } = await import(
      "../lib/catalog-upload.ts"
    );
    assert.deepEqual([...allowedContentTypes].sort(), [
      "image/png",
      "video/mp4",
    ]);
    assert.equal(contentTypeForKey("a.mp4"), "video/mp4");
    assert.equal(contentTypeForKey("A.MP4"), "video/mp4");
    assert.equal(contentTypeForKey("a.png"), "image/png");
    for (const key of ["a.gif", "a.mp4.exe", "mp4", "a", ".png.txt"])
      assert.equal(contentTypeForKey(key), null, key);
  },
);

test(
  "An upload request needs a valid key, type, size and slug",
  { todo: true },
  async () => {
    const { parseUploadRequest, maxUploadBytes } = await import(
      "../lib/catalog-upload.ts"
    );
    const ok = parseUploadRequest(request(), isValidFileKey);
    assert.deepEqual(ok, { ok: true, value: request() });
    assert.equal(
      parseUploadRequest(
        request({ key: "a.png", contentType: "image/png", size: 1 }),
        isValidFileKey,
      ).ok,
      true,
    );
    assert.equal(
      parseUploadRequest(request({ size: maxUploadBytes }), isValidFileKey).ok,
      true,
    );
    const bad = [
      request({ key: "../x.mp4" }),
      request({ key: "a/b.mp4" }),
      request({ key: "" }),
      request({ key: 5 }),
      request({ slug: "Aurora" }),
      request({ slug: "../aurora" }),
      request({ contentType: "video/webm" }),
      request({ contentType: "text/html" }),
      // The extension must agree with the declared type.
      request({ key: "a.png" }),
      request({ key: "a.mp4", contentType: "image/png" }),
      request({ size: 0 }),
      request({ size: -1 }),
      request({ size: 1.5 }),
      request({ size: "100" }),
      request({ size: maxUploadBytes + 1 }),
    ];
    for (const input of bad) {
      const result = parseUploadRequest(input, isValidFileKey);
      assert.equal(result.ok, false, JSON.stringify(input));
      assert.ok(result.error.length > 0);
    }
    assert.equal(parseUploadRequest({}, isValidFileKey).ok, false);
  },
);

test(
  "The object key sits below the scene slug",
  { todo: true },
  async () => {
    const { objectKey, parseConfirmRequest } = await import(
      "../lib/catalog-upload.ts"
    );
    assert.equal(objectKey("aurora", "a.mp4"), "aurora/a.mp4");
    assert.throws(() => objectKey("aurora", "../a.mp4"), /invalid/i);
    assert.throws(() => objectKey("Aurora", "a.mp4"), /invalid/i);
    assert.deepEqual(
      parseConfirmRequest({ slug: "aurora", key: "a.mp4" }, isValidFileKey),
      { ok: true, value: { slug: "aurora", key: "a.mp4" } },
    );
    assert.equal(
      parseConfirmRequest({ slug: "aurora", key: "a/b.mp4" }, isValidFileKey).ok,
      false,
    );
  },
);

test(
  "An uploaded object is checked after the upload",
  { todo: true },
  async () => {
    const { checkUploadedObject, maxUploadBytes } = await import(
      "../lib/catalog-upload.ts"
    );
    const good = { size: 1000, contentType: "video/mp4" };
    assert.equal(checkUploadedObject("a.mp4", good), null);
    assert.equal(
      checkUploadedObject("a.mp4", { ...good, contentType: "video/mp4; foo" }),
      null,
    );
    assert.match(checkUploadedObject("a.mp4", { ...good, size: 0 }), /empty/i);
    assert.match(
      checkUploadedObject("a.mp4", { ...good, size: maxUploadBytes + 1 }),
      /too large/i,
    );
    assert.match(
      checkUploadedObject("a.mp4", { ...good, contentType: "text/html" }),
      /type/i,
    );
    assert.match(
      checkUploadedObject("a.mp4", { size: undefined, contentType: undefined }),
      /empty/i,
    );
  },
);

test(
  "R2 counts as configured only with a private bucket of its own",
  { todo: true },
  async () => {
    const { r2Settings } = await import("../lib/catalog-upload.ts");
    const env = {
      R2_ACCOUNT_ID: "acc",
      R2_ACCESS_KEY_ID: "key",
      R2_SECRET_ACCESS_KEY: "secret",
      R2_BUCKET_PRIVATE: "private",
      R2_BUCKET_PUBLIC: "public",
    };
    assert.deepEqual(r2Settings(env), {
      accountId: "acc",
      accessKeyId: "key",
      secretAccessKey: "secret",
      bucket: "private",
    });
    assert.notEqual(r2Settings({ ...env, R2_BUCKET_PUBLIC: "" }), null);
    for (const missing of Object.keys(env).filter((k) => k !== "R2_BUCKET_PUBLIC"))
      assert.equal(r2Settings({ ...env, [missing]: "" }), null, missing);
    assert.equal(r2Settings({}), null);
    assert.equal(r2Settings({ ...env, R2_BUCKET_PUBLIC: "private" }), null);
  },
);
