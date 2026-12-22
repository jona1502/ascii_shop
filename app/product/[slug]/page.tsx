import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ProductCard } from "@/components/product-card";
import { ProductDetail } from "@/components/product-detail";
import { loadPreviews } from "@/components/preview-media";
import { getPreviewSources } from "@/components/preview-source";
import { getSettings } from "@/lib/settings";
import { checkoutClosedMessage, checkoutOpen } from "@/lib/settings-rules";
import { getCatalog, getProduct, getVariants } from "@/lib/catalog";
import { getOwnedScenes } from "@/lib/ownership";
import { relatedScenes } from "@/lib/related";
import { pageMetadata, posterImage } from "@/lib/seo";
import { getCategories } from "@/lib/categories";
import { pickVariant, variantParam } from "@/lib/variants";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ variant?: string | string[] }>;
};

async function resolveProduct({ params, searchParams }: Props) {
  const product = await getProduct((await params).slug);
  if (!product) notFound();
  if (product.variantOf) {
    // Scenes folded into a variant group live on the primary product's page.
    const primary = await getProduct(product.variantOf);
    const label = primary?.variants?.find(
      ({ slug }) => slug === product.slug,
    )?.label;
    if (!primary || !label) notFound();
    permanentRedirect(
      `/product/${primary.slug}?variant=${variantParam(label)}`,
    );
  }
  const variants = await getVariants(product);
  const requested = (await searchParams).variant;
  const selected = variants.length
    ? pickVariant(variants, Array.isArray(requested) ? requested[0] : requested)
    : undefined;
  return { product, variants, selected };
}

export async function generateMetadata(props: Props) {
  const { product, selected } = await resolveProduct(props);
  const shown = selected?.product ?? product;
  return pageMetadata({
    // Every variant of a scene counts as the one page of the primary scene.
    path: `/product/${product.slug}`,
    title: shown.name,
    description: shown.description,
    image: posterImage(shown.name, getPreviewSources(shown.slug).desktop),
  });
}

export default async function ProductPage(props: Props) {
  const { product, variants, selected } = await resolveProduct(props);
  const settings = await getSettings();
  const scenes = variants.length
    ? variants.map((entry) => entry.product)
    : [product];
  const [owned, catalog, categories, previews] = await Promise.all([
    getOwnedScenes(scenes.map(({ slug }) => slug)),
    getCatalog(),
    getCategories(),
    loadPreviews(),
  ]);
  // Every scene has a category. A hidden one is named but not linked.
  const category = categories.find(({ slug }) => slug === product.category)!;
  const categoryLink = {
    name: category.name,
    href: category.listed ? `/category/${category.slug}` : undefined,
  };
  const related = relatedScenes(catalog, product.slug);
  return (
    <main className="wrap shop-subpage">
      <nav className="shop-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span aria-hidden="true">/</span>
        {categoryLink.href ? (
          <Link href={categoryLink.href}>{categoryLink.name}</Link>
        ) : (
          <span>{categoryLink.name}</span>
        )}
        <span aria-hidden="true">/</span>
        <span>{product.groupName ?? product.name}</span>
      </nav>
      <ProductDetail
        key={product.slug}
        product={product}
        category={categoryLink}
        variants={variants}
        initialVariant={selected?.param}
        checkoutClosed={
          checkoutOpen(settings) ? undefined : checkoutClosedMessage
        }
        owned={[...owned]}
        sources={Object.fromEntries(
          scenes.map(({ slug }) => [
            slug,
            {
              desktop: previews(slug, "desktop"),
              quadrat: previews(slug, "quadrat"),
            },
          ]),
        )}
      />
      {related.length > 0 && (
        <section className="shop-section shop-related" aria-labelledby="related">
          <h2 id="related">More scenes</h2>
          <div className="shop-card-grid">
            {related.map((scene) => (
              <ProductCard key={scene.slug} product={scene} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
