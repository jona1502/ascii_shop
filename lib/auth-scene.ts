// No imports on purpose, so the tests can load this file directly.

type Scene = { slug: string; name: string; available: boolean };

/**
 * The scene shown beside a sign-in form, or nothing: without a live product
 * or a database the page keeps its ASCII art and works all the same.
 */
export async function loadAuthScene<Media>(
  slug: string,
  getProduct: (slug: string) => Promise<Scene | undefined>,
  loadPreviews: () => Promise<
    (slug: string, format: "quadrat") => Media
  >,
) {
  try {
    const product = await getProduct(slug);
    if (!product?.available) return undefined;
    const previews = await loadPreviews();
    return {
      name: product.name,
      href: `/product/${slug}`,
      // The square one fits both: half of a large screen, and the nearly
      // square picture on top of a phone.
      media: previews(slug, "quadrat"),
    };
  } catch {
    return undefined;
  }
}
