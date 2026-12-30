// Server only: rebuilds an uploaded picture, so that nothing but its pixels
// gets into the bucket. No `@/` imports.

/** Above the 48 MP of phone cameras, far below what would exhaust the memory. */
const maxPixels = 50_000_000;

/**
 * The picture in its own format, turned as the camera meant it and without
 * any metadata: sharp keeps none unless asked to. Rejects broken files and
 * pictures with too many pixels.
 */
export async function reencode(
  input: Uint8Array,
  type: "image/jpeg" | "image/png" | "image/webp",
) {
  // Loaded on use: this module reaches every page through lib/auth.ts, and a
  // broken native library must not take the shop down.
  const { default: sharp } = await import("sharp");
  const picture = sharp(input, {
    limitInputPixels: maxPixels,
    // A cut off file is refused instead of filled with grey.
    failOn: "truncated",
  }).autoOrient();
  if (type === "image/jpeg") picture.jpeg({ quality: 90 });
  else if (type === "image/webp") picture.webp({ quality: 90 });
  else picture.png();
  return picture.toBuffer();
}
