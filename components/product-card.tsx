import Link from "next/link";
import type { Product } from "@/lib/types";
import { Preview } from "./preview";
import { getPreviewSources } from "./preview-source";

import { priceText } from "./price-text";

export function ProductCard({
  product,
  priority,
}: {
  product: Product;
  /** The first card of a page that starts with its grid. */
  priority?: boolean;
}) {
  return (
    <Link className="shop-card" href={`/product/${product.slug}`}>
      <Preview
        src={getPreviewSources(product.slug).desktop}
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
