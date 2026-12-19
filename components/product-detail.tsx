"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { categories, type Package, type Product } from "@/lib/types";
import { Preview } from "./preview";
import { previewFormats, type PreviewFormat } from "./preview-source";
import { priceText } from "./price-text";
import type { VariantEntry } from "@/lib/variants";

const packageFormats: Record<Package["id"], string> = {
  desktop: "FHD, 2K and 4K · Still image",
  handy: "Portrait · Video and still image",
  komplett: "All formats · Videos and still images",
};

export function ProductDetail({
  product: primary,
  variants = [],
  initialVariant,
  sources,
}: {
  product: Product;
  /** Day/night style variants of the primary product; empty if it has none. */
  variants?: VariantEntry[];
  initialVariant?: string;
  /** Preview media per variant (keyed by scene slug). */
  sources: Record<string, Partial<Record<PreviewFormat, string>>>;
}) {
  const [variantId, setVariantId] = useState(initialVariant);
  const variant = variants.find(({ param }) => param === variantId);
  const product = variant?.product ?? primary;
  const activeParam = (variant ?? variants[0])?.param;
  const [format, setFormat] = useState<PreviewFormat>("desktop");
  const [packageId, setPackageId] = useState(product.packages[0].id);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ success: boolean }>();
  const router = useRouter();
  const selected =
    product.packages.find(({ id }) => id === packageId) ?? product.packages[0];

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(undefined), 4000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  function selectVariant(param: string) {
    setVariantId(param);
    // Keep the URL shareable and reload-safe without adding history entries.
    const url = new URL(window.location.href);
    if (param === variants[0]?.param) url.searchParams.delete("variant");
    else url.searchParams.set("variant", param);
    window.history.replaceState(window.history.state, "", url);
  }

  async function add() {
    setBusy(true);
    setNotice(undefined);
    try {
      const response = await fetch("/api/cart", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scene: product.slug, package: selected.id }),
      });
      setNotice({ success: response.ok });
      if (response.ok) router.refresh();
    } catch {
      setNotice({ success: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shop-product-grid">
      <section aria-label="Preview">
        <div className="shop-product-media">
          <Preview
            slug={product.slug}
            src={sources[product.slug]?.[format]}
            format={format}
          />
        </div>
        <fieldset className="shop-formats">
          <legend className="sr-only">Preview format</legend>
          {(Object.keys(previewFormats) as PreviewFormat[]).map((key) => (
            <label key={key}>
              <input
                className="sr-only"
                type="radio"
                name="preview-format"
                checked={key === format}
                onChange={() => setFormat(key)}
              />
              <span>{previewFormats[key]}</span>
            </label>
          ))}
        </fieldset>
      </section>
      <section className="shop-product-info">
        <Link
          className="shop-muted shop-product-category"
          href={`/category/${product.category}`}
        >
          {categories[product.category]}
        </Link>
        <h1>{product.name}</h1>
        {variants.length > 1 && (
          <fieldset className="shop-formats shop-variants">
            <legend className="sr-only">Time of day</legend>
            {variants.map(({ param, label }) => (
              <label key={param}>
                <input
                  className="sr-only"
                  type="radio"
                  name="variant"
                  checked={param === activeParam}
                  onChange={() => selectVariant(param)}
                />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
        )}
        <p className="text-ink-mute">{product.description}</p>
        <fieldset className="shop-packages" disabled={busy}>
          <legend>Choose a package</legend>
          {product.packages.map((option) => (
            <label key={option.id}>
              <input
                className="sr-only"
                type="radio"
                name="package"
                checked={option.id === packageId}
                onChange={() => setPackageId(option.id)}
              />
              <span className="shop-package-row">
                <span>
                  <span className="font-medium">{option.name}</span>
                  <small>{packageFormats[option.id]}</small>
                </span>
                {product.available && (
                  <span className="price">{priceText(option.price)}</span>
                )}
              </span>
            </label>
          ))}
        </fieldset>
        {product.available ? (
          <div className="shop-purchase">
            <p>
              <span className="price">{priceText(selected.price)}</span>{" "}
              <span className="shop-muted">incl. VAT</span>
            </p>
            <button type="button" className="btn" disabled={busy} onClick={add}>
              {busy ? "Adding…" : "Add to cart"}
            </button>
          </div>
        ) : (
          <button type="button" className="btn" disabled>
            Coming soon
          </button>
        )}
        <div role="status" aria-live="polite">
          {notice && (
            <p
              className={`toast ${notice.success ? "text-success" : "text-danger"}`}
            >
              {notice.success ? "Added to cart." : "Could not add to cart."}
            </p>
          )}
        </div>
        <div className="shop-files">
          <h2>Included files</h2>
          <div className="shop-file-tree">
            <p>{selected.id}/</p>
            <ul>
              {selected.files.map((file, index) => (
                <li key={file}>
                  <span aria-hidden="true">
                    {index === selected.files.length - 1 ? "└── " : "├── "}
                  </span>
                  {file}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
