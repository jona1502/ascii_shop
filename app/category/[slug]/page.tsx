import Link from "next/link";
import { notFound } from "next/navigation";
import { MotionToggle } from "@/components/motion-toggle";
import { ProductCard } from "@/components/product-card";
import { categories, type Category } from "@/lib/types";
import { getProducts } from "@/lib/catalog";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };

function getCategory(slug: string): Category {
  if (!Object.hasOwn(categories, slug)) notFound();
  return slug as Category;
}

export async function generateMetadata({ params }: Props) {
  const slug = getCategory((await params).slug);
  return pageMetadata({
    path: `/category/${slug}`,
    title: categories[slug],
    description: `Animated ASCII wallpapers for your desktop: ${categories[slug]} scenes.`,
  });
}

export default async function CategoryPage({ params }: Props) {
  const category = getCategory((await params).slug);
  const products = await getProducts(category);
  return (
    <main className="wrap shop-subpage">
      <nav className="shop-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span aria-hidden="true">/</span>
        <span>{categories[category]}</span>
      </nav>
      <header className="shop-catalog-header">
        <h1 className="shop-title">{categories[category]}</h1>
        <p className="shop-muted">
          {products.length} {products.length === 1 ? "scene" : "scenes"}
        </p>
        <MotionToggle className="mt-3" />
      </header>
      <h2 className="sr-only">Scenes</h2>
      <section className="shop-card-grid" aria-label="Scenes">
        {products.map((product) => (
          <ProductCard key={product.slug} product={product} />
        ))}
      </section>
    </main>
  );
}
