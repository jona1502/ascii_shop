import test from "node:test";
import assert from "node:assert/strict";

const load = () => import("../lib/page-view-rules.ts");

const plain = (path) => ({ path, productSlug: null, categorySlug: null });

test("public pages are tracked as they are", async () => {
  const { normalisePath } = await load();
  for (const path of [
    "/",
    "/cart",
    "/install",
    "/sign-in",
    "/sign-up",
    "/forgot-password",
    "/imprint",
    "/privacy",
    "/terms",
    "/withdrawal",
    "/checkout/success",
  ]) {
    assert.deepEqual(normalisePath(path), plain(path), path);
  }
});

test("query, hash and trailing slash are dropped", async () => {
  const { normalisePath } = await load();
  assert.deepEqual(
    normalisePath("/checkout/success?session_id=cs_test_secret"),
    plain("/checkout/success"),
  );
  assert.deepEqual(normalisePath("/privacy#cookies"), plain("/privacy"));
  assert.deepEqual(normalisePath("/cart/"), plain("/cart"));
  assert.deepEqual(normalisePath("/?utm_source=mail"), plain("/"));
});

test("product and category slugs are extracted", async () => {
  const { normalisePath } = await load();
  assert.deepEqual(normalisePath("/product/aurora_night/?variant=day"), {
    path: "/product/aurora_night",
    productSlug: "aurora_night",
    categorySlug: null,
  });
  assert.deepEqual(normalisePath("/category/nature"), {
    path: "/category/nature",
    productSlug: null,
    categorySlug: "nature",
  });
});

test("everything off the allowlist is rejected", async () => {
  const { normalisePath } = await load();
  for (const path of [
    "/admin",
    "/admin/customers",
    "/account",
    "/account/orders",
    "/api/page-view",
    "/nope",
    "/product",
    "/product/",
    "/product/a/b",
    "/product/Aurora",
    "/product/..",
    "/product/%2e%2e",
    "/category/nature/extra",
    "cart",
    "https://example.com/cart",
    "//example.com",
    "",
    "/product/" + "a".repeat(65),
    "/cart?" + "a".repeat(200),
  ]) {
    assert.equal(normalisePath(path), null, path);
  }
  for (const value of [undefined, null, 1, ["/cart"], { path: "/cart" }]) {
    assert.equal(normalisePath(value), null);
  }
});

const browsers = [
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
];

test("browsers are not bots", async () => {
  const { isBotUserAgent } = await load();
  for (const ua of browsers) assert.equal(isBotUserAgent(ua), false, ua);
});

test("bots, tools and empty user agents are bots", async () => {
  const { isBotUserAgent } = await load();
  for (const ua of [
    null,
    undefined,
    "",
    "   ",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; bingbot/2.0)",
    "SomeCrawler/1.0",
    "Baiduspider",
    "Mozilla/5.0 (compatible; Yahoo! Slurp)",
    "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) Chrome/131.0.0.0 Safari/537.36 Chrome-Lighthouse",
    "Slackbot-LinkExpanding 1.0",
    "Mozilla/5.0 (compatible; Google-InspectionTool/1.0)",
    "Mozilla/5.0 Google Web Preview",
    "facebookexternalhit/1.1",
    "curl/8.11.0",
    "Wget/1.25.0",
    "python-requests/2.32",
    "Go-http-client/2.0",
    "node",
    "axios/1.7.9",
  ]) {
    assert.equal(isBotUserAgent(ua), true, String(ua));
  }
});

test("DNT and Global Privacy Control opt out", async () => {
  const { isOptedOut } = await load();
  assert.equal(isOptedOut(new Headers({ dnt: "1" })), true);
  assert.equal(isOptedOut(new Headers({ "sec-gpc": "1" })), true);
  assert.equal(isOptedOut(new Headers({ dnt: "0" })), false);
  assert.equal(isOptedOut(new Headers()), false);
});

test("the day is the Berlin calendar day", async () => {
  const { berlinDay } = await load();
  assert.equal(berlinDay(new Date("2026-12-22T22:59:59Z")), "2026-12-22");
  assert.equal(berlinDay(new Date("2026-12-22T23:00:00Z")), "2026-12-23");
  assert.equal(berlinDay(new Date("2026-06-30T22:00:00Z")), "2026-07-01");
});

test("the visitor hash depends on salt, IP and user agent", async () => {
  const { visitorHash } = await load();
  const hash = visitorHash("salt", "203.0.113.7", "agent");
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(visitorHash("salt", "203.0.113.7", "agent"), hash);
  assert.notEqual(visitorHash("other", "203.0.113.7", "agent"), hash);
  assert.notEqual(visitorHash("salt", "203.0.113.8", "agent"), hash);
  assert.notEqual(visitorHash("salt", "203.0.113.7", "agent2"), hash);
  assert.ok(!hash.includes("203.0.113.7"));
  assert.match(visitorHash("salt", null, "agent"), /^[0-9a-f]{64}$/);
});

test("retention is 25 months and the daily cap 1000", async () => {
  const { RETENTION_MONTHS, MAX_VIEWS_PER_NETWORK_PER_DAY, retentionCutoff } =
    await load();
  assert.equal(RETENTION_MONTHS, 25);
  assert.equal(MAX_VIEWS_PER_NETWORK_PER_DAY, 1000);
  assert.equal(
    retentionCutoff(new Date("2026-12-22T10:00:00Z")).toISOString(),
    "2024-11-22T10:00:00.000Z",
  );
  // A month end is clamped instead of rolling into the next month.
  assert.equal(
    retentionCutoff(new Date("2026-03-31T10:00:00Z")).toISOString(),
    "2024-02-29T10:00:00.000Z",
  );
});

test("a variant counts for its primary scene", async () => {
  const { productView } = await load();
  assert.deepEqual(productView({ slug: "aurora" }), {
    path: "/product/aurora",
    productSlug: "aurora",
  });
  assert.deepEqual(productView({ slug: "aurora_day", variantOf: "aurora" }), {
    path: "/product/aurora",
    productSlug: "aurora",
  });
});

test("the body is read up to the limit only", async () => {
  const { readLimitedText, MAX_BODY_BYTES } = await load();
  const request = (body) =>
    new Request("http://shop.test/api/page-view", { method: "POST", body });
  assert.equal(MAX_BODY_BYTES, 1024);
  assert.equal(await readLimitedText(request('{"path":"/"}'), 1024), '{"path":"/"}');
  assert.equal(await readLimitedText(request("a".repeat(1024)), 1024), "a".repeat(1024));
  assert.equal(await readLimitedText(request("a".repeat(1025)), 1024), null);
  // The limit counts bytes, not characters.
  assert.equal(await readLimitedText(request("ä".repeat(600)), 1024), null);
  assert.equal(
    await readLimitedText(
      new Request("http://shop.test/api/page-view", { method: "POST" }),
      1024,
    ),
    "",
  );
});

test("an IPv6 address is limited by its /64 network", async () => {
  const { networkOf } = await load();
  assert.equal(networkOf("203.0.113.7"), "203.0.113.7");
  assert.equal(networkOf("2001:db8:1:2:3:4:5:6"), "2001:db8:1:2");
  assert.equal(networkOf("2001:0DB8:1:2::9"), "2001:db8:1:2");
  assert.equal(networkOf("2001:db8::1"), "2001:db8:0:0");
  assert.equal(networkOf("::1"), "0:0:0:0");
  assert.equal(networkOf("::ffff:203.0.113.7"), "203.0.113.7");
});

test("view times are stored by the hour", async () => {
  const { hourOf } = await load();
  assert.equal(
    hourOf(new Date("2026-12-22T10:59:59.999Z")).toISOString(),
    "2026-12-22T10:00:00.000Z",
  );
});

test("the custom page is counted, private orders are not", { todo: true }, async () => {
  const { normalisePath } = await import("../lib/page-view-rules.ts");
  const { labelPath } = await import("../lib/traffic.ts");
  assert.equal(normalisePath("/custom")?.path, "/custom");
  assert.equal(normalisePath("/account/custom/abc123"), null);
  assert.equal(normalisePath("/admin/custom/abc123"), null);
  assert.equal(labelPath("/custom"), "Custom wallpaper");
});
