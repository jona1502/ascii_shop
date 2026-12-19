import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductDetail } from "@/components/product-detail";
import { getPreviewSources } from "@/components/preview-source";
import { getProduct } from "@/lib/products";
import { categories } from "@/lib/types";

type Props = { params: Promise<{ slug: string }> };

async function resolveProduct({ params }: Props) {
  const product = getProduct((await params).slug);
  if (!product) notFound();
  return product;
}

export async function generateMetadata(props: Props) {
  const product = await resolveProduct(props);
  return { title: product.name, description: product.description };
}

export default async function ProductPage(props: Props) {
  const product = await resolveProduct(props);
  return (
    <main className="shop-wrap shop-subpage">
      <nav className="shop-breadcrumb" aria-label="Brotkrumennavigation">
        <Link href="/">Startseite</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/kategorie/${product.category}`}>
          {categories[product.category]}
        </Link>
        <span aria-hidden="true">/</span>
        <span>{product.name}</span>
      </nav>
      <ProductDetail
        key={product.slug}
        product={product}
        sources={getPreviewSources(product.slug)}
      />
    </main>
  );
}
