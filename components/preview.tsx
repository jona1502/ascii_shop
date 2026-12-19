"use client";

import { useState } from "react";
import { AsciiScene } from "./ascii-scene";
import { previewFormats, type PreviewFormat } from "./preview-source";

export function Preview({
  slug,
  src,
  format = "desktop",
  hover = false,
}: {
  slug: string;
  src?: string;
  format?: PreviewFormat;
  hover?: boolean;
}) {
  const [failedSource, setFailedSource] = useState<string>();
  const [engaged, setEngaged] = useState(false);
  const showVideo = src && failedSource !== src && (!hover || engaged);

  return (
    <div
      className={`shop-preview shop-preview-${format}`}
      onPointerEnter={hover ? () => setEngaged(true) : undefined}
      onPointerLeave={hover ? () => setEngaged(false) : undefined}
    >
      <AsciiScene slug={slug} />
      {showVideo && (
        <video
          key={src}
          src={src}
          className="shop-video"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-label={`Animierte Vorschau, ${previewFormats[format]}`}
          onError={() => setFailedSource(src)}
        />
      )}
      {(!src || failedSource === src) && (
        <span className="shop-preview-note">Illustration</span>
      )}
    </div>
  );
}
