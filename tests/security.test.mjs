import assert from "node:assert/strict";
import test from "node:test";
import { betterAuth } from "better-auth";

const origin = "https://shop.example";

/** Status codes of five wrong sign-ins, each sent with the given headers. */
async function signIns(headersOf) {
  const { clientIpOptions } = await import("../lib/security-rules.ts");
  const auth = betterAuth({
    baseURL: origin,
    secret: "test-secret-that-is-long-enough-for-tests",
    emailAndPassword: { enabled: true },
    rateLimit: { enabled: true },
    advanced: { ipAddress: clientIpOptions },
    logger: { disabled: true },
  });
  const statuses = [];
  for (let i = 0; i < 5; i++) {
    const response = await auth.handler(
      new Request(`${origin}/api/auth/sign-in/email`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin,
          ...headersOf(i),
        },
        body: JSON.stringify({ email: "a@example.test", password: "wrong-pass" }),
      }),
    );
    statuses.push(response.status);
  }
  return statuses;
}

test("visitors behind Cloudflare have separate sign-in limits", { todo: true }, async () => {
  const statuses = await signIns((i) => ({
    "cf-connecting-ip": `198.51.100.${i + 1}`,
    "x-forwarded-for": `198.51.100.${i + 1}, 172.68.1.1`,
  }));
  assert.ok(!statuses.includes(429), String(statuses));
});

test("a changing X-Forwarded-For does not evade the sign-in limit", { todo: true }, async () => {
  const statuses = await signIns((i) => ({
    "cf-connecting-ip": "198.51.100.50",
    "x-forwarded-for": `203.0.113.${i + 1}`,
  }));
  assert.deepEqual(statuses.slice(3), [429, 429]);
});

test("without a Cloudflare address X-Forwarded-For is not trusted", { todo: true }, async () => {
  const statuses = await signIns((i) => ({
    "x-forwarded-for": `203.0.113.${i + 1}`,
  }));
  assert.deepEqual(statuses.slice(3), [429, 429]);
});

test("every page forbids framing and MIME sniffing", { todo: true }, async () => {
  const { securityHeaders } = await import("../lib/security-rules.ts");
  const headers = new Headers(securityHeaders.map(({ key, value }) => [key, value]));
  assert.match(headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal(headers.get("x-frame-options"), "DENY");
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.equal(headers.get("referrer-policy"), "strict-origin-when-cross-origin");
});
