"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Product } from "@/lib/types";
import { Preview } from "./preview";
import { previewFormats, type PreviewFormat } from "./preview-source";
import { priceText } from "./price-text";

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
  const [status, setStatus] = useState<"added" | "error">();
  const router = useRouter();
  const selected =
    product.packages.find(({ id }) => id === packageId) ?? product.packages[0];

  async function add() {
    setBusy(true);
    setStatus(undefined);
    try {
      const response = await fetch("/api/cart", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scene: product.slug, package: selected.id }),
      });
      setStatus(response.ok ? "added" : "error");
      if (response.ok) router.refresh();
    } catch {
      setStatus("error");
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
        <h1 className="shop-title">{product.name}</h1>
        <p className="shop-muted">{product.description}</p>
        <fieldset className="shop-packages" disabled={busy}>
          <legend>Paket auswählen</legend>
          {product.packages.map((option) => (
            <label key={option.id}>
              <input
                type="radio"
                name="package"
                checked={option.id === packageId}
                onChange={() => {
                  setPackageId(option.id);
                  setStatus(undefined);
                }}
              />
              <span>
                {option.name}
                <small>{option.files.length} Dateien</small>
              </span>
              {product.available && <strong>{priceText(option.price)}</strong>}
            </label>
          ))}
        </fieldset>
        {product.available ? (
          <>
            <p className="shop-tax">Inkl. Umsatzsteuer</p>
            <button
              type="button"
              className="shop-button"
              disabled={busy}
              onClick={add}
            >
              {busy ? "Wird hinzugefügt …" : "In den Warenkorb"}
            </button>
            <div role="status">
              {status === "added" && (
                <>
                  Im Warenkorb.{" "}
                  <Link className="shop-accent underline" href="/warenkorb">
                    Warenkorb ansehen
                  </Link>
                </>
              )}
              {status === "error" &&
                "Das Paket konnte nicht hinzugefügt werden. Versuche es erneut."}
            </div>
          </>
        ) : (
          <p className="shop-unavailable">Bald verfügbar</p>
        )}
        <div className="shop-files">
          <h2>Enthaltene Dateien</h2>
          <ul>
            {selected.files.map((file) => (
              <li key={file}>{file}</li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
