import Link from "next/link";
import { packHighlights } from "@/lib/pack-files";
import type { Product } from "@/lib/types";
import { Preview } from "./preview";
import { loadPreviews } from "./preview-media";

import { priceText } from "./price-text";

// The full home grid ("Popular"): one column on phones, up to five on wide screens.
const gridSizes =
  "(width < 640px) calc(100vw - 32px), (width < 1024px) 45vw, (width < 1280px) 325px, (width < 1440px) 25vw, (width < 1920px) 19vw, 15vw";
// The large grid of the category and product pages: at most three.
const largeSizes =
  "(width < 640px) calc(100vw - 32px), (width < 1056px) 45vw, (width < 1280px) 500px, (width < 1440px) 40vw, 26vw";

export async function ProductCard({
  product,
  priority,
  large = false,
  sizes,
}: {
  product: Product;
  /** The first card of a page that starts with its grid. */
  priority?: boolean;
  /** For `shop-card-grid-large`: also says what the pack contains. */
  large?: boolean;
  /** Rendered width in a grid of its own, as under "New". */
  sizes?: string;
}) {
  const previews = await loadPreviews();
  const pack = product.packages[0];
  const details = [
    packHighlights(pack.files),
    product.variants?.map(({ label }) => label).join(" / "),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Link className="shop-card" href={`/product/${product.slug}`}>
      <Preview
        media={previews(product.slug, "desktop", true)}
        sizes={sizes ?? (large ? largeSizes : gridSizes)}
        hover
        priority={priority}
      />
      <div className={`shop-card-meta ${large ? "shop-card-meta-large" : ""}`}>
        <h3>{product.groupName ?? product.name}</h3>
        <span>{product.available ? priceText(pack.price) : "Coming soon"}</span>
        {large && details && <p>{details}</p>}
      </div>
    </Link>
  );
}
