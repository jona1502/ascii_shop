import test from "node:test";
import assert from "node:assert/strict";

// A banned account must not count as signed in, even with an old cookie.
const load = () => import("../lib/session-rules.ts");
const now = new Date("2026-12-20T12:00:00Z");

test(
  "a ban without an end date blocks the session",
  { todo: "not implemented yet" },
  async () => {
    const { isBannedUser } = await load();
    assert.equal(isBannedUser({ banned: true, banExpires: null }, now), true);
    assert.equal(isBannedUser({ banned: true }, now), true);
  },
);

test(
  "a ban that has not expired blocks, an expired one does not",
  { todo: "not implemented yet" },
  async () => {
    const { isBannedUser } = await load();
    const later = new Date("2026-12-21T00:00:00Z");
    const earlier = new Date("2026-12-19T00:00:00Z");
    assert.equal(isBannedUser({ banned: true, banExpires: later }, now), true);
    assert.equal(isBannedUser({ banned: true, banExpires: earlier }, now), false);
  },
);

test(
  "users that are not banned are not blocked",
  { todo: "not implemented yet" },
  async () => {
    const { isBannedUser } = await load();
    assert.equal(isBannedUser({ banned: false, banExpires: null }, now), false);
    assert.equal(isBannedUser({ banned: null }, now), false);
    assert.equal(isBannedUser(undefined, now), false);
  },
);
