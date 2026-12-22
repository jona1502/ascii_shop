// No imports on purpose, so the tests can load this file directly.

const base = "https://shop.invalid";

/** The value itself and every further percent-decoding of it, or null. */
function decodings(value: string) {
  const layers = [value];
  for (let round = 0; round < 5; round += 1) {
    const last = layers[layers.length - 1];
    let next: string;
    try {
      next = decodeURIComponent(last);
    } catch {
      return null;
    }
    if (next === last) return layers;
    layers.push(next);
  }
  return null;
}

function isInternal(value: string) {
  // Browsers read a backslash as a slash and drop tabs and newlines.
  if (/[\\\u0000-\u001f\u007f-\u009f]/.test(value)) return false;
  const path = value.split(/[?#]/, 1)[0];
  if (!path.startsWith("/") || path.includes("//")) return false;
  const segments = path.toLowerCase().split("/").slice(1);
  if (segments.some((segment) => segment === "." || segment === ".."))
    return false;
  // Returning to a sign-in step would go in circles.
  return !["api", "sign-in", "two-factor"].includes(segments[0]);
}

/**
 * Where to go after sign-in. `?next=` is visitor input, so only a path on this
 * shop passes; everything else becomes the fallback.
 */
export function safeReturnPath(value: unknown, fallback = "/account") {
  // Printable ASCII only: this also has to fit into a Location header.
  if (typeof value !== "string" || !/^[\x21-\x7e]{1,512}$/.test(value))
    return fallback;
  if (!decodings(value)?.every(isInternal)) return fallback;
  // Browsers also resolve encoded dot segments, so check where it really leads.
  const target = new URL(value, base);
  return target.origin === base && decodings(target.pathname)?.every(isInternal)
    ? value
    : fallback;
}
