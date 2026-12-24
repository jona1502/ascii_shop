"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { PreviewMedia } from "@/lib/preview-files";
import type { Product } from "@/lib/types";
import { Preview } from "./preview";
import { previewFormats, type PreviewFormat } from "./preview-source";
import { priceText } from "./price-text";
import { OwnedNotice } from "./owned-notice";
import { MotionToggle } from "./motion-toggle";
import { variantGroupLabel, type VariantEntry } from "@/lib/variants";
import { describeFile, packGroups } from "@/lib/pack-files";
import { descriptionParagraphs } from "@/lib/description";

// Shown instead of the internal pack id, which orders keep.
const packFolder = "wallpaper-pack";

export function ProductDetail({
  product: primary,
  category,
  variants = [],
  initialVariant,
  sources,
  checkoutClosed,
  owned = [],
  priceNote,
}: {
  product: Product;
  /** Name of its category, with a link while the shop offers it. */
  category: { name: string; href?: string };
  /** Day/night style variants of the primary product; empty if it has none. */
  variants?: VariantEntry[];
  initialVariant?: string;
  /** Preview media per variant (keyed by scene slug). */
  sources: Record<string, Partial<Record<PreviewFormat, PreviewMedia>>>;
  /** Notice shown instead of the buy button while checkout is paused. */
  checkoutClosed?: string;
  /** Scenes (or variants) the signed-in customer has bought already. */
  owned?: string[];
  /** What the price says about VAT, if anything. */
  priceNote?: string;
}) {
  const [variantId, setVariantId] = useState(initialVariant);
  const variant = variants.find(({ param }) => param === variantId);
  const product = variant?.product ?? primary;
  const activeParam = (variant ?? variants[0])?.param;
  const [format, setFormat] = useState<PreviewFormat>("desktop");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ success: boolean }>();
  // The notice stays while its link is focused.
  const [reading, setReading] = useState(false);
  const router = useRouter();
  const selected = product.packages[0];

  useEffect(() => {
    if (!notice || reading) return;
    // The success notice has a link, which needs more time to reach.
    const timeout = window.setTimeout(
      () => setNotice(undefined),
      notice.success ? 8000 : 4000,
    );
    return () => window.clearTimeout(timeout);
  }, [notice, reading]);

  function selectVariant(param: string) {
    setVariantId(param);
    // Keep the URL shareable and reload-safe without adding history entries.
    const url = new URL(window.location.href);
    if (param === variants[0]?.param) url.searchParams.delete("variant");
    else url.searchParams.set("variant", param);
    window.history.replaceState(window.history.state, "", url);
  }

  async function add() {
    if (busy) return;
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
            name={product.name}
            media={sources[product.slug]?.[format]}
            format={format}
            priority
          />
        </div>
        <div className="shop-preview-controls">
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
          <MotionToggle />
        </div>
      </section>
      <section className="shop-product-info">
        {category.href ? (
          <Link
            className="shop-muted shop-product-category"
            href={category.href}
          >
            {category.name}
          </Link>
        ) : (
          <span className="shop-muted shop-product-category">
            {category.name}
          </span>
        )}
        <h1>{product.name}</h1>
        {variants.length > 1 && (
          <fieldset className="shop-formats shop-variants">
            <legend className="sr-only">
              {variantGroupLabel(variants.map(({ label }) => label))}
            </legend>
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
        {descriptionParagraphs(product.description).map((paragraph, index) => (
          <p key={index} className="whitespace-pre-line text-ink-mute">
            {paragraph}
          </p>
        ))}
        {owned.includes(product.slug) && <OwnedNotice />}
        {product.available ? (
          <div className="shop-purchase">
            <p>
              <span className="price">{priceText(selected.price)}</span>{" "}
              {priceNote && <span className="shop-muted">{priceNote}</span>}
            </p>
            {checkoutClosed && (
              <p role="status" className="text-sm text-ink-mute">
                {checkoutClosed}
              </p>
            )}
            <button
              type="button"
              className="btn"
              // Not disabled while busy: that would drop the keyboard focus.
              aria-disabled={busy || undefined}
              disabled={Boolean(checkoutClosed)}
              onClick={add}
            >
              {busy ? "Adding…" : "Add to cart"}
            </button>
          </div>
        ) : (
          <button type="button" className="btn" disabled>
            Coming soon
          </button>
        )}
        <div
          role="status"
          aria-live="polite"
          onFocus={() => setReading(true)}
          onBlur={() => setReading(false)}
        >
          {notice && (
            <p
              className={`toast ${notice.success ? "text-success" : "text-danger"}`}
            >
              {notice.success ? (
                <>
                  Added to cart.{" "}
                  <Link className="underline underline-offset-4" href="/cart">
                    View cart
                  </Link>
                </>
              ) : (
                "Could not add to cart."
              )}
            </p>
          )}
        </div>
        <div className="shop-pack">
          <h2>What you get</h2>
          <ul>
            {packGroups(selected.files).map(({ title, detail, sizes }) => (
              <li key={title}>
                <div>
                  <h3>{title}</h3>
                  <p>{detail}</p>
                </div>
                {sizes.length > 0 && (
                  <ul
                    className="shop-pack-sizes"
                    aria-label={`${title}: sizes`}
                  >
                    {sizes.map((size) => (
                      <li key={size}>{size}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
          <Link href="/install">How to install</Link>
        </div>
        <details className="shop-files">
          <summary>
            Show {selected.files.length}{" "}
            {selected.files.length === 1 ? "file" : "files"}
          </summary>
          <div className="shop-file-tree">
            <p>{packFolder}/</p>
            <ul>
              {selected.files.map((file, index) => (
                <li key={file}>
                  <span aria-hidden="true">
                    {index === selected.files.length - 1 ? "└── " : "├── "}
                  </span>
                  {file}
                  {describeFile(file) && (
                    <>
                      {" "}
                      <span className="whitespace-nowrap text-ink-mute">
                        ({describeFile(file)})
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </details>
      </section>
    </div>
  );
}
