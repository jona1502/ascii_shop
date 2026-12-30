"use client";

import Link from "next/link";
import { useState } from "react";
import { Preview } from "@/components/preview";
import type { LibraryCard as Card } from "@/lib/account-library";
import type { PreviewMedia } from "@/lib/preview-files";
import { variantGroupLabel } from "@/lib/variants";

const sizes =
  "(width < 640px) calc(100vw - 32px), (width < 1440px) 45vw, 30vw";

export function LibraryCard({
  card,
  href,
  custom,
  media,
  available,
}: {
  card: Card;
  /** The product page, unless the scene is no longer in the shop. */
  href?: string;
  /** A made to order wallpaper: it has a chat instead of a preview. */
  custom?: { chat: string; ordered: string };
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
      {custom ? (
        <div
          className="grid aspect-video place-items-center rounded-md border border-line bg-surface font-mono text-sm text-ink-mute"
          aria-hidden="true"
        >
          &gt; made for you
        </div>
      ) : (
        <Preview media={media[scene.slug]} sizes={sizes} hover />
      )}
      <h2>
        {href ? <Link href={href}>{card.name}</Link> : card.name}
      </h2>
      {custom && (
        <p className="flex flex-wrap items-center gap-x-4 text-sm text-ink-mute">
          <span>Ordered {custom.ordered}</span>
          <Link
            className="inline-flex min-h-11 items-center underline"
            href={custom.chat}
          >
            Open the chat
          </Link>
        </p>
      )}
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
