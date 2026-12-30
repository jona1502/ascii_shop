"use client";

import Link from "next/link";
import { useState } from "react";
import { Preview } from "@/components/preview";
import type { LibraryCard as Card } from "@/lib/account-library";
import type { PreviewMedia } from "@/lib/preview-files";
import { variantGroupLabel } from "@/lib/variants";

const sizes =
  "(width < 656px) calc(100vw - 32px), (width < 980px) 45vw, (width < 1280px) 325px, (width < 1600px) 26vw, 19vw";

export function LibraryCard({
  card,
  href,
  media,
  available,
}: {
  card: Card;
  /** The product page, unless the scene is no longer in the shop. */
  href?: string;
  media: Record<string, PreviewMedia>;
  /** False while the storage cannot serve downloads. */
  available: boolean;
}) {
  const [slug, setSlug] = useState(card.scenes[0].slug);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ text: string; failed: boolean }>();
  const scene = card.scenes.find((entry) => entry.slug === slug)!;

  async function download(file: string) {
    if (busy) return;
    setBusy(true);
    setStatus(undefined);
    try {
      const response = await fetch("/api/account/download", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ item: scene.itemId, file }),
      });
      const result = (await response.json()) as {
        url?: string;
        error?: string;
      };
      if (response.ok && result.url) {
        setStatus({ text: "Your download is starting.", failed: false });
        // The storage answers with an attachment, so the page stays.
        window.location.assign(result.url);
      } else
        setStatus({
          text: result.error ?? "The download failed.",
          failed: true,
        });
    } catch {
      setStatus({ text: "The download failed.", failed: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="account-card">
      <Preview media={media[scene.slug]} sizes={sizes} hover />
      <h2>
        {href ? <Link href={href}>{card.name}</Link> : card.name}
      </h2>
      {card.scenes.length > 1 && (
        <fieldset className="shop-formats">
          <legend className="sr-only">
            {variantGroupLabel(card.scenes.map(({ label }) => label))}
          </legend>
          {card.scenes.map((entry) => (
            <label key={entry.slug}>
              <input
                className="sr-only"
                type="radio"
                name={`variant-${card.slug}`}
                checked={entry.slug === slug}
                onChange={() => {
                  setSlug(entry.slug);
                  setStatus(undefined);
                }}
              />
              <span>{entry.label}</span>
            </label>
          ))}
        </fieldset>
      )}
      {scene.groups.length === 0 && (
        <p className="text-sm text-ink-mute">
          The files of this scene are not available right now.
        </p>
      )}
      <ul className="account-files">
        {scene.groups.map(({ title, entries }) => (
          <li key={title}>
            <h3>{title}</h3>
            <div>
              {entries.map(({ label, file }) => (
                <button
                  key={file}
                  type="button"
                  aria-label={`Download ${scene.name}, ${title}, ${label}`}
                  aria-disabled={busy || undefined}
                  disabled={!available}
                  onClick={() => download(file)}
                >
                  {label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p
        role="status"
        className={`text-sm ${status?.failed ? "text-danger" : "text-ink-mute"}`}
      >
        {status?.text}
      </p>
    </article>
  );
}
