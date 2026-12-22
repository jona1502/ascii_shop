import test from "node:test";
import assert from "node:assert/strict";

test("The support address is used only when it is a plain email address", { todo: true }, async () => {
  const { supportEmail } = await import("../lib/support.ts");
  assert.equal(supportEmail("help@shop.example"), "help@shop.example");
  assert.equal(supportEmail("  help@shop.example \n"), "help@shop.example");
  for (const value of [
    undefined,
    "",
    "   ",
    "help",
    "help@shop",
    "a b@shop.example",
    "Help <help@shop.example>",
    "help@shop.example?subject=x",
    "a@shop.example,b@shop.example",
  ]) {
    assert.equal(supportEmail(value), undefined, String(value));
  }
});

test("The suspended account message names the support address if there is one", { todo: true }, async () => {
  const { authFailure } = await import("../lib/auth-failure.ts");
  const banned = { status: 403, code: "BANNED_USER" };
  assert.equal(
    authFailure(banned, "Sign-in failed.", "help@shop.example"),
    "This account has been suspended and cannot sign in. Contact us at help@shop.example.",
  );
  assert.equal(
    authFailure({ status: 401 }, "Sign-in failed.", "help@shop.example"),
    "Sign-in failed.",
  );
});

test("The help page is in the sitemap and counted in the statistics", { todo: true }, async () => {
  const { sitemapPaths } = await import("../lib/seo.ts");
  const { normalisePath } = await import("../lib/page-view-rules.ts");
  assert.deepEqual(sitemapPaths([]), ["/", "/install", "/help"]);
  assert.equal(normalisePath("/help#new-links")?.path, "/help");
});
