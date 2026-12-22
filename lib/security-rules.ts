// No imports on purpose, so the tests can load this file directly.

/**
 * Where Better Auth reads the client address for its rate limits and sessions.
 * Cloudflare always overwrites this header. X-Forwarded-For is left out: with
 * several proxies it holds a list, which Better Auth ignores, and then all
 * visitors share one sign-in limit.
 * Only reliable while the server accepts web traffic from Cloudflare alone.
 */
export const clientIpOptions = { ipAddressHeaders: ["cf-connecting-ip"] };
