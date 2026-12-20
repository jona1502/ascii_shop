/**
 * Exact Origin comparison for state-changing requests. The expected origin is
 * the one of BETTER_AUTH_URL, or of the request URL when it is not set.
 * A missing Origin header never matches.
 */
export function isSameOrigin(
  origin: string | null,
  shopUrl: string | undefined,
  requestUrl: string,
) {
  if (!origin) return false;
  return origin === (shopUrl ? new URL(shopUrl) : new URL(requestUrl)).origin;
}

export function hasShopOrigin(request: Request) {
  return isSameOrigin(
    request.headers.get("origin"),
    process.env.BETTER_AUTH_URL,
    request.url,
  );
}
