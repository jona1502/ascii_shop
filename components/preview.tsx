"use client";

import { useEffect, useRef, useState } from "react";
import { previewLabel } from "@/lib/preview-label";
import { useAnimationsPaused } from "./motion-toggle";
import { previewFormats, type PreviewFormat } from "./preview-source";

export function Preview({
  name,
  src,
  format = "desktop",
  hover = false,
}: {
  /** Scene name. Leave it out where the preview is decoration. */
  name?: string;
  src?: string;
  format?: PreviewFormat;
  hover?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [engaged, setEngaged] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [touch, setTouch] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [missing, setMissing] = useState<string>();
  const paused = useAnimationsPaused();
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const mobile = matchMedia("(hover: none), (pointer: coarse)");
    function update() {
      setAllowed(!motion.matches);
      setTouch(mobile.matches);
    }
    update();
    motion.addEventListener("change", update);
    mobile.addEventListener("change", update);
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry.isIntersecting),
    );
    const media = ref.current!;
    observer.observe(media);
    const card = media.closest("a") ?? media;
    const enter = () => setEngaged(true);
    const leave = () => setEngaged(false);
    card.addEventListener("pointerenter", enter);
    card.addEventListener("pointerleave", leave);
    card.addEventListener("focus", enter);
    card.addEventListener("blur", leave);
    return () => {
      observer.disconnect();
      card.removeEventListener("pointerenter", enter);
      card.removeEventListener("pointerleave", leave);
      card.removeEventListener("focus", enter);
      card.removeEventListener("blur", leave);
      motion.removeEventListener("change", update);
      mobile.removeEventListener("change", update);
    };
  }, []);
  const poster = src?.replace(/\.mp4$/, ".jpg");
  const play = allowed && !paused && visible && (!hover || touch || engaged);
  const label = previewLabel(name, previewFormats[format]);
  return (
    <div ref={ref} className={`shop-preview shop-preview-${format} bg-surface`}>
      {src && play && failed !== src ? (
        <video
          className="w-full h-full object-cover"
          key={src}
          autoPlay
          muted
          loop
          playsInline
          poster={poster}
          src={src}
          aria-label={label || undefined}
          aria-hidden={label ? undefined : true}
          onError={() => setFailed(src)}
        />
      ) : poster && missing !== poster ? (
        // The remote preview bucket is configured at runtime, and serves pre-sized posters.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="w-full h-full object-cover"
          src={poster}
          alt={label}
          loading="lazy"
          onError={() => setMissing(poster)}
        />
      ) : (
        <span className="grid h-full place-items-center text-sm text-ink-mute">
          Preview coming soon
        </span>
      )}
    </div>
  );
}
