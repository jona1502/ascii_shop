import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { MotionToggle } from "@/components/motion-toggle";
import { ProductCard } from "@/components/product-card";
import { metaDescriptionLength, summaryText } from "@/lib/description";
import { getListedCategories } from "@/lib/categories";
import { getProducts } from "@/lib/catalog";
import { customPath } from "@/lib/custom-order-rules";
import { pageMetadata, siteUrl } from "@/lib/seo";
import { getSettings } from "@/lib/settings";
import { breadcrumbData } from "@/lib/structured-data";

type Props = { params: Promise<{ slug: string }> };

/**
 * Hidden and empty categories answer 404 like hidden scenes do. A redirect
 * would outlive the moment the category comes back.
 */
async function resolveCategory({ params }: Props) {
  const { slug } = await params;
  const category = (await getListedCategories()).find(
    (entry) => entry.slug === slug,
  );
  if (!category) notFound();
  return category;
}

export async function generateMetadata(props: Props) {
  const { slug, name, description } = await resolveCategory(props);
  return pageMetadata({
    path: `/category/${slug}`,
    title: name,
    description:
      summaryText(description, metaDescriptionLength) ||
      `Animated ASCII wallpapers for your desktop: ${name} scenes.`,
  });
}

export default async function CategoryPage(props: Props) {
  const category = await resolveCategory(props);
  const [products, settings] = await Promise.all([
    getProducts(category.slug),
    getSettings(),
  ]);
  return (
    <main className="wrap shop-subpage">
      <JsonLd
        data={breadcrumbData(siteUrl(process.env.BETTER_AUTH_URL), [
          { name: "Home", path: "/" },
          { name: category.name, path: `/category/${category.slug}` },
        ])}
      />
      <nav className="shop-breadcrumb" aria-label="Breadcrumb">
        <Link href="/">Home</Link>
        <span aria-hidden="true">/</span>
        <span>{category.name}</span>
      </nav>
      <header className="shop-catalog-header">
        <div>
          <h1 className="shop-title">{category.name}</h1>
          <p className="shop-muted">
            {products.length} {products.length === 1 ? "scene" : "scenes"}
          </p>
          {category.description && (
            <p className="shop-muted whitespace-pre-line">
              {category.description}
            </p>
          )}
        </div>
        <MotionToggle />
      </header>
      <h2 className="sr-only">Scenes</h2>
      <section
        className="shop-card-grid shop-card-grid-large"
        aria-label="Scenes"
      >
        {products.map((product, index) => (
          <ProductCard
            key={product.slug}
            product={product}
            large
            priority={index === 0}
          />
        ))}
      </section>
      {settings.customOrders && (
        <p className="shop-muted mt-12">
          Looking for your own motif?{" "}
          <Link
            href={customPath}
            className="text-ink underline underline-offset-4"
          >
            Order a custom wallpaper
          </Link>
        </p>
      )}
    </main>
  );
}
