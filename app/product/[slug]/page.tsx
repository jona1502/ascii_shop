import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { ProductCard } from "@/components/product-card";
import { ProductDetail } from "@/components/product-detail";
import { loadPreviews } from "@/components/preview-media";
import { getPreviewSources } from "@/components/preview-source";
import { getSettings } from "@/lib/settings";
import { checkoutClosedMessage, checkoutOpen } from "@/lib/settings-rules";
import { getCatalog, getProduct, getVariants } from "@/lib/catalog";
import { metaDescriptionLength, summaryText } from "@/lib/description";
import { getOwnedScenes } from "@/lib/ownership";
import { relatedScenes } from "@/lib/related";
import { pageMetadata, posterImage, siteUrl } from "@/lib/seo";
import { getCategories } from "@/lib/categories";
import { breadcrumbData, productData } from "@/lib/structured-data";
import { priceNote } from "@/lib/tax-mode";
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
    // An empty text keeps the default description of the shop.
    description:
      summaryText(shown.description, metaDescriptionLength) || undefined,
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
  const title = product.groupName ?? product.name;
  const origin = siteUrl(process.env.BETTER_AUTH_URL);
  return (
    <main className="wrap shop-subpage">
      <JsonLd
        data={productData({
          origin,
          primary: product,
          variants,
          checkoutOpen: checkoutOpen(settings),
          images: (slug) => {
            const { desktop, quadrat } = getPreviewSources(slug);
            return [desktop, quadrat].flatMap((video) => {
              const poster = posterImage(slug, video);
              return poster ? [poster.url] : [];
            });
          },
        })}
      />
      <JsonLd
        data={breadcrumbData(origin, [
          { name: "Home", path: "/" },
          { name: categoryLink.name, path: categoryLink.href },
          { name: title, path: `/product/${product.slug}` },
        ])}
      />
      <nav className="shop-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span aria-hidden="true">/</span>
        {categoryLink.href ? (
          <Link href={categoryLink.href}>{categoryLink.name}</Link>
        ) : (
          <span>{categoryLink.name}</span>
        )}
        <span aria-hidden="true">/</span>
        <span>{title}</span>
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
        priceNote={priceNote(process.env)}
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
        <section
          className="shop-section shop-related"
          aria-labelledby="related"
        >
          <h2 id="related">More scenes</h2>
          <div className="shop-card-grid shop-card-grid-related">
            {related.map((scene) => (
              <ProductCard key={scene.slug} product={scene} large />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
