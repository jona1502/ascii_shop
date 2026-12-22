import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/admin-session-rules.ts");

test("browsers are named in plain words", { todo: true }, async () => {
  const { browserName } = await load();
  const mozilla = "Mozilla/5.0 ";
  const webkit = "AppleWebKit/537.36 (KHTML, like Gecko) ";
  const cases = [
    ["(X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0", "Firefox on Linux"],
    [`(Windows NT 10.0; Win64; x64) ${webkit}Chrome/140.0 Safari/537.36`, "Chrome on Windows"],
    [`(Windows NT 10.0; Win64; x64) ${webkit}Chrome/140.0 Safari/537.36 Edg/140.0`, "Edge on Windows"],
    [`(X11; Linux x86_64) ${webkit}Chrome/140.0 Safari/537.36 OPR/120.0`, "Opera on Linux"],
    [`(Macintosh; Intel Mac OS X 10_15_7) ${webkit}Version/18.0 Safari/605.1.15`, "Safari on macOS"],
    [`(iPhone; CPU iPhone OS 18_0 like Mac OS X) ${webkit}Version/18.0 Mobile/15E148 Safari/604.1`, "Safari on iPhone"],
    [`(iPad; CPU OS 18_0 like Mac OS X) ${webkit}CriOS/140.0 Mobile/15E148 Safari/604.1`, "Chrome on iPad"],
    [`(Linux; Android 15; K) ${webkit}SamsungBrowser/28.0 Chrome/130.0 Mobile Safari/537.36`, "Samsung Internet on Android"],
  ];
  for (const [agent, name] of cases) assert.equal(browserName(mozilla + agent), name);
  assert.equal(browserName("curl/8.0"), "Unknown browser");
  assert.equal(browserName(""), "Unknown browser");
  assert.equal(browserName(null), "Unknown browser");
});

test("only plain session ids are looked up", { todo: true }, async () => {
  const { isSessionId } = await load();
  assert.equal(isSessionId("9f1c2a7e-1b2c-4d5e-8f90-123456789abc"), true);
  assert.equal(isSessionId("AbC123_-"), true);
  assert.equal(isSessionId(""), false);
  assert.equal(isSessionId("a/b"), false);
  assert.equal(isSessionId("x".repeat(65)), false);
  assert.equal(isSessionId(["a"]), false);
  assert.equal(isSessionId(undefined), false);
});
