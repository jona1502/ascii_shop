// No imports on purpose, so the tests can load this file directly.

/**
 * Where Better Auth reads the client address for its rate limits and sessions.
 * Cloudflare always overwrites this header. X-Forwarded-For is left out: with
 * several proxies it holds a list, which Better Auth ignores, and then all
 * visitors share one sign-in limit.
 * Only reliable while the server accepts web traffic from Cloudflare alone.
 */
export const clientIpOptions = { ipAddressHeaders: ["cf-connecting-ip"] };

/**
 * Sent with every response. The policy does not restrict scripts: Next.js uses
 * inline scripts, which would need a nonce per request.
 */
export const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value:
      "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
];
