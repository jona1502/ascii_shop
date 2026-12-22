import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ProductDetail } from "@/components/product-detail";
import { getPreviewSources } from "@/components/preview-source";
import { getSettings } from "@/lib/settings";
import { checkoutClosedMessage, checkoutOpen } from "@/lib/settings-rules";
import { getProduct, getVariants } from "@/lib/catalog";
import { pageMetadata, posterImage } from "@/lib/seo";
import { categories } from "@/lib/types";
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
  return (
    <main className="wrap shop-subpage">
      <nav className="shop-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/category/${product.category}`}>
          {categories[product.category]}
        </Link>
        <span aria-hidden="true">/</span>
        <span>{product.groupName ?? product.name}</span>
      </nav>
      <ProductDetail
        key={product.slug}
        product={product}
        variants={variants}
        initialVariant={selected?.param}
        checkoutClosed={
          checkoutOpen(settings) ? undefined : checkoutClosedMessage
        }
        sources={Object.fromEntries(
          scenes.map(({ slug }) => [slug, getPreviewSources(slug)]),
        )}
      />
    </main>
  );
}
