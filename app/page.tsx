import Link from "next/link";
import { Hero } from "@/components/hero";
import { Preview } from "@/components/preview";
import { getPreviewSources } from "@/components/preview-source";
import { ProductCard } from "@/components/product-card";
import { getCatalog } from "@/lib/catalog";
import { homeSelection } from "@/lib/catalog-home";
import { pageMetadata } from "@/lib/seo";
import { categories, type Category, type Product } from "@/lib/types";

export const metadata = pageMetadata({ path: "/" });

const categoryScenes = {
  nature: "aurora",
  cities: "cologne_day",
  football: "arminia",
} satisfies Record<Category, string>;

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

function ProductSection({
  id,
  title,
  products,
}: {
  id: string;
  title: string;
  products: Product[];
}) {
  if (!products.length) return null;
  return (
    <section id={id} className="shop-section" aria-labelledby={id + "-title"}>
      <h2 id={id + "-title"}>{title}</h2>
      <div className="shop-card-grid">
        {products.map((product) => (
          <ProductCard key={product.slug} product={product} />
        ))}
      </div>
    </section>
  );
}

export default async function Home() {
  const { fresh, popular, hero, heroFeatured } = homeSelection(await getCatalog());
  return (
    <main>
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
        <ProductSection id="new" title="New" products={fresh} />
        <section
          id="categories"
          className="shop-section"
          aria-labelledby="categories-title"
        >
          <h2 id="categories-title">Categories</h2>
          <div className="shop-category-grid">
            {(Object.keys(categories) as Category[]).map((category) => {
              const scene = categoryScenes[category];
              return (
                <Link
                  key={category}
                  href={`/category/${category}`}
                  className="shop-category-card"
                >
                  <Preview
                    slug={scene}
                    src={getPreviewSources(scene).desktop}
                  />
                  <span>{categories[category]}</span>
                </Link>
              );
            })}
          </div>
        </section>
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
