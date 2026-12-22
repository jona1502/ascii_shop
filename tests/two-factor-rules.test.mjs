import test from "node:test";
import assert from "node:assert/strict";

const rules = () => import("../lib/two-factor-rules.ts");

const admin = { role: "admin", twoFactorEnabled: true };
const now = new Date("2026-12-22T12:00:00Z");
const minutesAgo = (minutes) => new Date(now.getTime() - minutes * 60_000);

test("guests and non-admins never get into the admin area", async () => {
  const { adminAccess } = await rules();
  assert.equal(adminAccess(null), "guest");
  assert.equal(
    adminAccess({
      user: { role: "user", twoFactorEnabled: true },
      session: { twoFactorVerifiedAt: now },
    }),
    "forbidden",
  );
});

test("an admin without a confirmed second factor has to set it up", async () => {
  const { adminAccess } = await rules();
  for (const twoFactorEnabled of [false, null, undefined]) {
    assert.equal(
      adminAccess({
        user: { role: "admin", twoFactorEnabled },
        session: { twoFactorVerifiedAt: now },
      }),
      "setup",
    );
  }
});

test("a session that never passed the code is refused", async () => {
  const { adminAccess } = await rules();
  for (const twoFactorVerifiedAt of [null, undefined]) {
    assert.equal(
      adminAccess({ user: admin, session: { twoFactorVerifiedAt } }),
      "code",
    );
  }
  assert.equal(
    adminAccess({ user: admin, session: { twoFactorVerifiedAt: minutesAgo(600) } }),
    "ok",
  );
});

test("a code counts as fresh for 15 minutes", async () => {
  const { isFreshCode } = await rules();
  assert.equal(isFreshCode(minutesAgo(0), now), true);
  assert.equal(isFreshCode(minutesAgo(14).toISOString(), now), true);
  assert.equal(isFreshCode(minutesAgo(16), now), false);
  assert.equal(isFreshCode(null, now), false);
  assert.equal(isFreshCode("nonsense", now), false);
});

test("codes are cleaned up and anything else is rejected", async () => {
  const { normaliseCode } = await rules();
  assert.equal(normaliseCode("totp", " 123 456 "), "123456");
  assert.equal(normaliseCode("totp", "12345"), null);
  assert.equal(normaliseCode("totp", "abcdef"), null);
  assert.equal(normaliseCode("totp", 123456), null);
  assert.equal(normaliseCode("backup", " aB3de-9Fgh1 "), "aB3de-9Fgh1");
  assert.equal(normaliseCode("backup", "aB3de9Fgh1"), "aB3de-9Fgh1");
  assert.equal(normaliseCode("backup", "123456"), null);
});

// Every HTTP endpoint of the plugin is off: the shop calls it server-side, where
// the attempt limit, replay check and audit entries apply. A plugin update that
// adds an endpoint makes this test fail.
test("all endpoints of the installed two-factor plugin are disabled", async () => {
  const { twoFactorPluginPaths } = await rules();
  const { twoFactor } = await import("better-auth/plugins/two-factor");
  const paths = Object.values(twoFactor().endpoints)
    .map((endpoint) => endpoint.path)
    .filter(Boolean);
  assert.ok(paths.length > 0);
  assert.deepEqual(
    paths.filter((path) => !twoFactorPluginPaths.includes(path)),
    [],
  );
});

test("a day allows 20 wrong codes, four short windows", { todo: true }, async () => {
  const limits = await rules();
  assert.equal(limits.MAX_DAILY_CODE_ATTEMPTS, 20);
  assert.equal(limits.DAY_WINDOW_SECONDS, 24 * 60 * 60);
  assert.ok(limits.MAX_DAILY_CODE_ATTEMPTS > limits.MAX_CODE_ATTEMPTS);
});

test("the wait is told in minutes, then in hours", { todo: true }, async () => {
  const { waitText } = await rules();
  assert.equal(waitText(-5), "1 minute");
  assert.equal(waitText(1000), "1 minute");
  assert.equal(waitText(15 * 60_000), "15 minutes");
  assert.equal(waitText(60 * 60_000), "60 minutes");
  assert.equal(waitText(61 * 60_000), "2 hours");
  assert.equal(waitText(23.5 * 60 * 60_000), "24 hours");
});
