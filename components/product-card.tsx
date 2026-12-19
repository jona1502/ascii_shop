import Link from "next/link";
import type { Product } from "@/lib/types";
import { Preview } from "./preview";
import { getPreviewSources } from "./preview-source";

import { priceText } from "./price-text";

export function ProductCard({ product }: { product: Product }) {
  const minPrice = Math.min(...product.packages.map((option) => option.price));
  return (
    <Link className="shop-card" href={`/produkt/${product.slug}`}>
      <Preview
        slug={product.slug}
        src={getPreviewSources(product.slug).desktop}
        hover
      />
      <div className="shop-card-meta">
        <h3>{product.name}</h3>
        <span>
          {product.available ? `ab ${priceText(minPrice)}` : "Bald verfügbar"}
        </span>
        <span aria-hidden="true">↗</span>
      </div>
    </Link>
  );
}
