import test from "node:test";
import assert from "node:assert/strict";

test(
  "A presigned upload signs content-length and content-type under <slug>/",
  async () => {
    // Fake credentials: presigning is local, nothing leaves the machine.
    Object.assign(process.env, {
      R2_ACCOUNT_ID: "fakeaccount",
      R2_ACCESS_KEY_ID: "fakekeyid",
      R2_SECRET_ACCESS_KEY: "fakesecret",
      R2_BUCKET_PRIVATE: "fake-private",
      R2_BUCKET_PUBLIC: "fake-public",
    });
    const { presignUpload } = await import("../lib/r2-admin.ts");
    const { objectKey } = await import("../lib/catalog-upload.ts");
    const url = new URL(
      await presignUpload(
        objectKey("aurora", "aurora-3840x2160.mp4"),
        "video/mp4",
        1234,
      ),
    );
    const signed = url.searchParams.get("X-Amz-SignedHeaders").split(";");
    assert.ok(signed.includes("content-length"), signed.join());
    assert.ok(signed.includes("content-type"), signed.join());
    // The key stays under <slug>/ and the bucket is the private one.
    assert.equal(url.pathname, "/aurora/aurora-3840x2160.mp4");
    assert.equal(url.hostname, "fake-private.fakeaccount.r2.cloudflarestorage.com");
    assert.throws(() => objectKey("aurora", "../other/x.mp4"));
    assert.throws(() => objectKey("../x", "a.mp4"));
  },
);
