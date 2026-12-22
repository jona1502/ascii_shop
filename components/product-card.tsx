import Link from "next/link";
import type { Product } from "@/lib/types";
import { Preview } from "./preview";
import { loadPreviews } from "./preview-media";

import { priceText } from "./price-text";

// The grid: one column on phones, up to five on wide screens.
const sizes =
  "(width < 640px) calc(100vw - 32px), (width < 1024px) 45vw, (width < 1440px) 30vw, (width < 1920px) 22vw, 18vw";

export async function ProductCard({
  product,
  priority,
}: {
  product: Product;
  /** The first card of a page that starts with its grid. */
  priority?: boolean;
}) {
  const previews = await loadPreviews();
  return (
    <Link className="shop-card" href={`/product/${product.slug}`}>
      <Preview
        media={previews(product.slug, "desktop", true)}
        sizes={sizes}
        hover
        priority={priority}
      />
      <div className="shop-card-meta">
        <h3>{product.groupName ?? product.name}</h3>
        <span>
          {product.available ? priceText(product.packages[0].price) : "Coming soon"}
        </span>
      </div>
    </Link>
  );
}
