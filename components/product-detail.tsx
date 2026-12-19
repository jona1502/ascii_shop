"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { categories, type Package, type Product } from "@/lib/types";
import { Preview } from "./preview";
import { previewFormats, type PreviewFormat } from "./preview-source";
import { priceText } from "./price-text";

const packageFormats: Record<Package["id"], string> = {
  desktop: "FHD, 2K und 4K · Standbild",
  handy: "Hochformat · Video und Standbild",
  komplett: "Alle Formate · Videos und Standbilder",
};

export function ProductDetail({
  product,
  sources,
}: {
  product: Product;
  sources: Partial<Record<PreviewFormat, string>>;
}) {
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
      <section aria-label="Vorschau">
        <div className="shop-product-media">
          <Preview slug={product.slug} src={sources[format]} format={format} />
        </div>
        <fieldset className="shop-formats">
          <legend className="sr-only">Vorschauformat</legend>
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
          href={`/kategorie/${product.category}`}
        >
          {categories[product.category]}
        </Link>
        <h1>{product.name}</h1>
        <p className="text-ink-mute">{product.description}</p>
        <fieldset className="shop-packages" disabled={busy}>
          <legend>Paket auswählen</legend>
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
              <span className="shop-muted">inkl. USt.</span>
            </p>
            <button type="button" className="btn" disabled={busy} onClick={add}>
              {busy ? "Wird hinzugefügt …" : "In den Warenkorb"}
            </button>
          </div>
        ) : (
          <button type="button" className="btn" disabled>
            Bald verfügbar
          </button>
        )}
        <div role="status" aria-live="polite">
          {notice && (
            <p
              className={`toast ${notice.success ? "text-success" : "text-danger"}`}
            >
              {notice.success ? "Im Warenkorb." : "Hinzufügen fehlgeschlagen."}
            </p>
          )}
        </div>
        <div className="shop-files">
          <h2>Enthaltene Dateien</h2>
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
