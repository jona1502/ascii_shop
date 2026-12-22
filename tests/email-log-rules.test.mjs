import test from "node:test";
import assert from "node:assert/strict";

// Pure rules for the mail log: kinds and the error text that may be stored.
const load = () => import("../lib/email-log-rules.ts");
const todo = { todo: true };

test("order mails are logged as order or order_renewed", todo, async () => {
  const { orderMailKind } = await load();
  assert.equal(orderMailKind(false), "order");
  assert.equal(orderMailKind(true), "order_renewed");
});

test("a harmless error message is kept", todo, async () => {
  const { mailLogError } = await load();
  assert.equal(
    mailLogError(new Error("Files for an order item are missing.")),
    "Files for an order item are missing.",
  );
  assert.equal(
    mailLogError(
      new Error("Resend did not accept the email (validation_error)."),
    ),
    "Resend did not accept the email (validation_error).",
  );
});

test("URLs are removed from error texts", todo, async () => {
  const { mailLogError } = await load();
  for (const [message, secret] of [
    [
      "GET https://acc.r2.cloudflarestorage.com/b/a.mp4?X-Amz-Signature=abc123 failed",
      /r2\.cloudflarestorage|X-Amz|abc123/,
    ],
    [
      "Link http://localhost:3000/api/auth/verify-email?token=s3cr3t was rejected",
      /s3cr3t|verify-email/,
    ],
    ["Cannot reach postgresql://shop:hunter2@db:5432/shop", /hunter2/],
    ["Bad path /reset-password/x?token=s3cr3t here", /s3cr3t/],
  ]) {
    const text = mailLogError(new Error(message));
    assert.doesNotMatch(text, secret);
    assert.match(text, /\[url\]/);
  }
});

test("tokens and credentials are redacted", todo, async () => {
  const { mailLogError } = await load();
  for (const [message, secret] of [
    ["Invalid key re_AbCdEf123456_ghij", /AbCdEf123456/],
    ["Header Authorization: Bearer abc.def-ghi rejected", /abc\.def/],
    ["token=s3cr3t is expired", /s3cr3t/],
    ['{"secretAccessKey": "s3cr3t"} refused', /s3cr3t/],
    ["Unknown id 9f8a7b6c5d4e3f2a1b0c9f8a7b6c5d4e", /9f8a7b6c/],
    ["Bad eyJhbGciOiJIUzI1NiJ9.eyJhIjoxfQ.c2lnbmF0dXJl", /eyJ/],
  ]) {
    assert.doesNotMatch(mailLogError(new Error(message)), secret, message);
  }
});

test("error texts are one line of at most 300 characters", todo, async () => {
  const { mailLogError } = await load();
  const text = mailLogError(new Error("Invalid invocation:\n\n" + "a ".repeat(500)));
  assert.equal(text.length, 300);
  assert.doesNotMatch(text, /\n/);
});

test("values that are not errors give a usable text", todo, async () => {
  const { mailLogError } = await load();
  assert.equal(mailLogError("plain failure"), "plain failure");
  assert.equal(mailLogError(undefined), "Unknown error");
  assert.equal(mailLogError({ url: "https://example.com" }), "Unknown error");
  assert.equal(mailLogError(new Error("")), "Unknown error");
});
