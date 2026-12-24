import test from "node:test";
import assert from "node:assert/strict";

test("every endpoint of the code plugin that is not used is disabled", async () => {
  const { unusedCodePaths } = await import("../lib/admin-paths.ts");
  const { emailOTP } = await import("better-auth/plugins");
  const used = ["/email-otp/send-verification-otp", "/email-otp/verify-email"];
  const paths = Object.values(
    emailOTP({ sendVerificationOTP: async () => {} }).endpoints,
  )
    .map((endpoint) => endpoint.path)
    .filter((path) => path && !used.includes(path));
  assert.ok(paths.length > 0);
  assert.deepEqual(
    paths.filter((path) => !unusedCodePaths.includes(path)),
    [],
  );
});

test("a typed or pasted code keeps its digits only", async () => {
  const { codeDigits } = await import("../lib/email-code-rules.ts");
  assert.equal(codeDigits(" 123 456 "), "123456");
  assert.equal(codeDigits("123-456\n"), "123456");
  assert.equal(codeDigits("1234567"), "123456");
  assert.equal(codeDigits("abc"), "");
});

test("wrong, expired and used up codes are told apart", async () => {
  const { authFailure } = await import("../lib/auth-failure.ts");
  const texts = ["INVALID_OTP", "OTP_EXPIRED", "TOO_MANY_ATTEMPTS"].map(
    (code) => authFailure({ status: 400, code }, "fallback"),
  );
  assert.equal(new Set([...texts, "fallback"]).size, 4);
});

test("account mails name the shop and preview something else", async () => {
  const { authMails } = await import("../lib/auth-mail-texts.ts");
  for (const [kind, { subject, preview, title }] of Object.entries(authMails)) {
    assert.match(subject, /ASCII Shop/, kind);
    assert.ok(!preview.includes(title) && !subject.includes(preview), kind);
    assert.doesNotMatch(`${subject} ${preview}`, /\d{6}/, kind);
  }
});
