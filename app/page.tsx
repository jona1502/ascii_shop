import Link from "next/link";
import { Hero } from "@/components/hero";
import { JsonLd } from "@/components/json-ld";
import { Preview } from "@/components/preview";
import { loadPreviews } from "@/components/preview-media";
import { ProductCard } from "@/components/product-card";
import { getCatalog } from "@/lib/catalog";
import { homeSelection } from "@/lib/catalog-home";
import { getListedCategories } from "@/lib/categories";
import { coverSceneOf } from "@/lib/category-rules";
import { pageMetadata, siteUrl } from "@/lib/seo";
import { socialLinks } from "@/lib/social-links";
import { homeData } from "@/lib/structured-data";
import type { Product } from "@/lib/types";

export const metadata = pageMetadata({ path: "/" });

const steps = [
  [
    "Pick a scene",
    "Browse the wallpapers in the previews and find your favorite.",
  ],
  [
    "Buy the wallpaper pack",
    "One pack per scene: desktop and square videos plus stills.",
  ],
  ["Download instantly", "After payment, you get the download links by email."],
] as const;

// A tile of the two 2x2 grids: half of its section, which is half of the
// content column (.wrap) from 1024px up while both are there.
const tileSizes = (paired: boolean) =>
  "(width < 640px) calc(50vw - 24px), (width < 1024px) 45vw, " +
  (paired
    ? "(width < 1280px) 228px, (width < 3000px) calc(20vw - 28px), 572px"
    : "(width < 1280px) 500px, 40vw");

function ProductSection({
  id,
  title,
  products,
  sizes,
}: {
  id: string;
  title: string;
  products: Product[];
  sizes?: string;
}) {
  if (!products.length) return null;
  return (
    <section id={id} className="shop-section" aria-labelledby={id + "-title"}>
      <h2 id={id + "-title"}>{title}</h2>
      <div className="shop-card-grid">
        {products.map((product) => (
          <ProductCard key={product.slug} product={product} sizes={sizes} />
        ))}
      </div>
    </section>
  );
}

export default async function Home() {
  const [catalog, categories, previews] = await Promise.all([
    getCatalog(),
    getListedCategories(),
    loadPreviews(),
  ]);
  const { fresh, popular, hero, heroFeatured } = homeSelection(catalog);
  // At most four, a 2x2 grid; the navbar links all of them.
  const shownCategories = categories.slice(0, 4);
  const sizes = tileSizes(fresh.length > 0 && shownCategories.length > 0);
  return (
    <main>
      {homeData(
        siteUrl(process.env.BETTER_AUTH_URL),
        socialLinks.map(({ href }) => href),
      ).map((data) => (
        <JsonLd key={data["@type"]} data={data} />
      ))}
      <Hero
        target={
          hero && {
            slug: hero.slug,
            name: hero.groupName ?? hero.name,
            featured: heroFeatured,
          }
        }
      />
      <div className="wrap shop-home">
        {(fresh.length > 0 || shownCategories.length > 0) && (
          // Side by side on wide screens, "New" first when stacked.
          <div className="shop-home-top">
            <ProductSection
              id="new"
              title="New"
              products={fresh}
              sizes={sizes}
            />
            {shownCategories.length > 0 && (
              <section
                id="categories"
                className="shop-section"
                aria-labelledby="categories-title"
              >
                <h2 id="categories-title">Categories</h2>
                <div className="shop-category-grid">
                  {shownCategories.map((category) => {
                    // A listed category has a scene, so there is always a cover.
                    const scene = coverSceneOf(category, catalog)!;
                    return (
                      <Link
                        key={category.slug}
                        href={`/category/${category.slug}`}
                        className="shop-category-card"
                      >
                        <Preview
                          media={previews(scene, "desktop", true)}
                          sizes={sizes}
                          hover
                        />
                        <span>{category.name}</span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
        <section
          id="how-it-works"
          className="shop-section"
          aria-labelledby="how-it-works-title"
        >
          <h2 id="how-it-works-title">How it works</h2>
          <ol className="shop-steps">
            {steps.map(([title, detail], index) => (
              <li key={title}>
                <span aria-hidden="true">{index + 1}</span>
                <h3>{title}</h3>
                <p>{detail}</p>
              </li>
            ))}
          </ol>
        </section>
        <ProductSection id="popular" title="Popular" products={popular} />
      </div>
    </main>
  );
}
