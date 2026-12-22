import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Every HTTP endpoint of the better-auth admin plugin must stay disabled.
// A plugin update that adds an endpoint makes this test fail.
test(
  "all endpoints of the installed admin plugin are in the disabled list",
  async () => {
    const { adminPluginPaths } = await import("../lib/admin-paths.ts");
    const { admin } = await import("better-auth/plugins");
    const paths = Object.values(admin({ adminRoles: ["admin"] }).endpoints)
      .map((endpoint) => endpoint.path)
      .filter(Boolean);
    assert.ok(paths.length > 0);
    const missing = paths.filter((path) => !adminPluginPaths.includes(path));
    assert.deepEqual(missing, []);
  },
);

// Better Auth lists and ends sessions on endpoints of its own, past the audit
// log, and the list hands session tokens to the browser.
test("the session endpoints of better-auth are disabled", { todo: true }, async () => {
  const { unusedSessionPaths } = await import("../lib/admin-paths.ts");
  const { betterAuth } = await import("better-auth");
  const auth = betterAuth({
    baseURL: "http://localhost:3000",
    secret: "invented-secret-for-this-test-0123456789",
  });
  const paths = Object.values(auth.api)
    .map((endpoint) => endpoint.path)
    .filter((path) => /^\/(list|revoke)-[a-z-]*sessions?$/.test(path ?? ""));
  assert.equal(paths.length, 4);
  assert.deepEqual([...unusedSessionPaths].sort(), paths.sort());
  assert.match(
    readFileSync(new URL("../lib/auth.ts", import.meta.url), "utf8"),
    /disabledPaths: \[[^\]]*\.\.\.unusedSessionPaths/,
  );
});
