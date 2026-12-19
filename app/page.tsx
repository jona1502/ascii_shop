import Link from "next/link";
import { getProduct, getProducts } from "@/lib/products";
import { categories, type Category } from "@/lib/types";
import { Preview } from "@/components/preview";
import { ProductCard } from "@/components/product-card";
import { getPreviewSources } from "@/components/preview-source";

const categoryScenes = {
  nature: "underwater",
  cities: "cologne_day",
  football: "arminia",
} satisfies Record<Category, string>;

export default function Home() {
  const featured = getProduct("aurora")!;
  const newScenes = getProducts().filter(({ slug }) =>
    ["aurora", "waves", "cologne_day"].includes(slug),
  );
  const popularScenes = getProducts().filter(({ slug }) =>
    ["campfire", "nyc", "cologne"].includes(slug),
  );
  return (
    <main className="shop-wrap shop-home">
      <section className="shop-hero" aria-labelledby="shop-heading">
        <Preview
          slug={featured.slug}
          src={getPreviewSources(featured.slug).desktop}
        />
        <div className="shop-hero-shade" aria-hidden="true" />
        <div className="shop-hero-content">
          <p className="shop-kicker">
            <span aria-hidden="true" /> DIGITALE WALLPAPER
          </p>
          <h1 id="shop-heading">
            ASCII in
            <br />
            <span>Bewegung.</span>
          </h1>
          <p>
            Animierte Wallpaper für Desktop und Handy. Als nahtlose Loops und
            Standbilder.
          </p>
          <Link className="shop-button" href="#kategorien">
            Szenen entdecken <span aria-hidden="true">↓</span>
          </Link>
        </div>
        <Link className="shop-featured" href={`/produkt/${featured.slug}`}>
          {featured.name} <span aria-hidden="true">↗</span>
        </Link>
      </section>
      <section id="kategorien" className="shop-section">
        <h2>Kategorien</h2>
        <div className="shop-card-grid">
          {(Object.keys(categories) as Category[]).map((category) => (
            <Link
              key={category}
              href={`/kategorie/${category}`}
              className="shop-category-card"
            >
              <Preview
                slug={categoryScenes[category]}
                src={getPreviewSources(categoryScenes[category]).desktop}
                hover
              />
              <div>
                <span>{getProducts(category).length} Szenen</span>
                <h3>{categories[category]}</h3>
              </div>
              <span className="shop-category-arrow" aria-hidden="true">
                ↗
              </span>
            </Link>
          ))}
        </div>
      </section>
      {(
        [
          ["Neu", newScenes],
          ["Beliebt", popularScenes],
        ] as const
      ).map(([heading, scenes]) => (
        <section key={heading} className="shop-section">
          <h2>{heading}</h2>
          <div className="shop-card-grid">
            {scenes.map((product) => (
              <ProductCard key={product.slug} product={product} />
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
