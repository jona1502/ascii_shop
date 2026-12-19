import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/product-card";
import { categories, type Category } from "@/lib/types";
import { getProducts } from "@/lib/products";

type Props = { params: Promise<{ slug: string }> };

function getCategory(slug: string): Category {
  if (!Object.hasOwn(categories, slug)) notFound();
  return slug as Category;
}

export async function generateMetadata({ params }: Props) {
  return { title: categories[getCategory((await params).slug)] };
}

export default async function CategoryPage({ params }: Props) {
  const category = getCategory((await params).slug);
  const products = getProducts(category);
  return (
    <main className="shop-wrap shop-subpage">
      <nav className="shop-breadcrumb" aria-label="Brotkrumennavigation">
        <Link href="/">Startseite</Link>
        <span aria-hidden="true">/</span>
        <span>{categories[category]}</span>
      </nav>
      <header className="shop-catalog-header">
        <h1 className="shop-title">{categories[category]}</h1>
        <p className="shop-muted">{products.length} Szenen</p>
      </header>
      <section className="shop-card-grid" aria-label="Szenen">
        {products.map((product) => (
          <ProductCard key={product.slug} product={product} />
        ))}
      </section>
    </main>
  );
}
