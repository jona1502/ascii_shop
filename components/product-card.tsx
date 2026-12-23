import Link from "next/link";
import { packHighlights } from "@/lib/pack-files";
import type { Product } from "@/lib/types";
import { Preview } from "./preview";
import { loadPreviews } from "./preview-media";

import { priceText } from "./price-text";

// The home grid: one column on phones, up to five on wide screens.
const sizes =
  "(width < 640px) calc(100vw - 32px), (width < 1024px) 45vw, (width < 1440px) 30vw, (width < 1920px) 22vw, 18vw";
// The large grid of the category and product pages: at most three.
const largeSizes =
  "(width < 640px) calc(100vw - 32px), (width < 1440px) 45vw, 30vw";

export async function ProductCard({
  product,
  priority,
  large = false,
}: {
  product: Product;
  /** The first card of a page that starts with its grid. */
  priority?: boolean;
  /** For `shop-card-grid-large`: also says what the pack contains. */
  large?: boolean;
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
        sizes={large ? largeSizes : sizes}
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
