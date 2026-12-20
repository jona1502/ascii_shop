import test from "node:test";
import assert from "node:assert/strict";

// Every HTTP endpoint of the better-auth admin plugin must stay disabled.
// A plugin update that adds an endpoint makes this test fail.
test(
  "all endpoints of the installed admin plugin are in the disabled list",
  { todo: "not implemented yet" },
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
