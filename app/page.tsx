import Link from "next/link";
import { Hero } from "@/components/hero";
import { Preview } from "@/components/preview";
import { getPreviewSources } from "@/components/preview-source";
import { ProductCard } from "@/components/product-card";
import { getCatalog } from "@/lib/catalog";
import { categories, type Category, type Product } from "@/lib/types";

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
  ["Buy a package", "One wallpaper pack per scene: desktop and square videos plus stills."],
  ["Download instantly", "After payment, you get the download links by email."],
] as const;

function ProductSection({
  id,
  title,
  slugs,
  catalog,
}: {
  id: string;
  title: string;
  slugs: string[];
  catalog: Product[];
}) {
  const find = (slug: string) => catalog.find((p) => p.slug === slug);
  // Scenes folded into a variant group are shown as their primary product.
  // Scenes that are not in the catalog (draft, archived) are left out.
  const products = slugs
    .map((slug) => {
      const product = find(slug);
      return product?.variantOf ? find(product.variantOf) : product;
    })
    .filter((product) => product !== undefined);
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
  const catalog = await getCatalog();
  return (
    <main>
      <Hero />
      <div className="wrap shop-home">
        <ProductSection
          id="neu"
          title="New"
          slugs={["aurora", "cologne_day", "underwater", "nyc", "bielefeld"]}
          catalog={catalog}
        />
        <section className="shop-section" aria-labelledby="kategorien">
          <h2 id="kategorien">Categories</h2>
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
        <section className="shop-section" aria-labelledby="ablauf">
          <h2 id="ablauf">How it works</h2>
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
        <ProductSection
          id="beliebt"
          title="Popular"
          slugs={["campfire", "nyc", "cologne", "aurora", "underwater"]}
          catalog={catalog}
        />
      </div>
    </main>
  );
}
