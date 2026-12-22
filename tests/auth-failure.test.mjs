import test from "node:test";
import assert from "node:assert/strict";

// The message has to match the cause, or people think their password is wrong.
const load = () => import("../lib/auth-failure.ts");

test("the rate limit is named whatever the form", { todo: true }, async () => {
  const { authFailure } = await load();
  assert.equal(
    authFailure({ status: 429 }, "Sign-up failed."),
    "Please wait before trying again.",
  );
});

test("a banned account gets its own message", { todo: true }, async () => {
  const { authFailure } = await load();
  assert.equal(
    authFailure({ status: 403, code: "BANNED_USER" }, "Sign-in failed."),
    "This account has been suspended and cannot sign in.",
  );
});

test("every other error keeps the fallback", { todo: true }, async () => {
  const { authFailure } = await load();
  assert.equal(
    authFailure(
      { status: 401, code: "INVALID_EMAIL_OR_PASSWORD" },
      "Sign-in failed.",
    ),
    "Sign-in failed.",
  );
});
