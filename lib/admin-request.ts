/** Parses a request body as a JSON object. An empty body is `{}`; anything else that is not a plain object is `null`. */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  if (!text.trim()) return {};
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== "object" || value === null || Array.isArray(value))
      return null;
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}

const ADDRESS = /^[0-9a-fA-F:.]{2,45}$/;

function valid(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed && ADDRESS.test(trimmed) ? trimmed : null;
}

/**
 * Client IP behind Cloudflare and a reverse proxy: `cf-connecting-ip` if it
 * looks like an IP, else the last X-Forwarded-For entry (the one the nearest
 * proxy appended; leading entries can be spoofed by the client), else null.
 */
export function clientIp(headers: Headers) {
  const cloudflare = valid(headers.get("cf-connecting-ip"));
  if (cloudflare) return cloudflare;
  return valid(headers.get("x-forwarded-for")?.split(",").at(-1));
}
