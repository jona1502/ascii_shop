"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { previewLabel } from "@/lib/preview-label";
import {
  createVideoSlot,
  savesData,
  visibilityThresholds,
  type Connection,
} from "@/lib/preview-play";
import { useAnimationsPaused } from "./motion-toggle";
import { previewFormats, type PreviewFormat } from "./preview-source";

// On a phone one video at a time, shared by all previews of the page.
const videos = createVideoSlot<Element>((a, b) =>
  Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING),
);

// Removing the element alone does not stop a download that is running.
function release(video: HTMLVideoElement | null) {
  if (!video) return;
  return () =>
    queueMicrotask(() => {
      if (video.isConnected) return;
      video.removeAttribute("src");
      video.load();
    });
}

export function Preview({
  name,
  src,
  format = "desktop",
  hover = false,
  priority = false,
}: {
  /** Scene name. Leave it out where the preview is decoration. */
  name?: string;
  src?: string;
  format?: PreviewFormat;
  hover?: boolean;
  /** The first large picture of the page: loaded at once, not lazily. */
  priority?: boolean;
}) {
  const [media, setMedia] = useState<HTMLDivElement | null>(null);
  const [ratio, setRatio] = useState<number>();
  const [frugal, setFrugal] = useState(false);
  const [settled, setSettled] = useState(false);
  const [engaged, setEngaged] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [touch, setTouch] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [missing, setMissing] = useState<string>();
  const paused = useAnimationsPaused();
  useEffect(() => {
    if (!media) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const mobile = matchMedia("(hover: none), (pointer: coarse)");
    const { connection } = navigator as Navigator & {
      connection?: Connection & Partial<EventTarget>;
    };
    function update() {
      setAllowed(!motion.matches);
      setTouch(mobile.matches);
      setFrugal(savesData(connection));
    }
    update();
    motion.addEventListener("change", update);
    mobile.addEventListener("change", update);
    connection?.addEventListener?.("change", update);
    const observer = new IntersectionObserver(
      ([entry]) =>
        setRatio(entry.isIntersecting ? entry.intersectionRatio : undefined),
      { threshold: visibilityThresholds },
    );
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
      connection?.removeEventListener?.("change", update);
    };
  }, [media]);
  // Whether this preview would play if it were the only one.
  const wants =
    Boolean(src) &&
    allowed &&
    !paused &&
    !frugal &&
    ratio !== undefined &&
    (!hover || touch || engaged);
  const queued = touch && wants;
  useEffect(() => {
    if (media && queued) return () => videos.withdraw(media);
  }, [media, queued]);
  useEffect(() => {
    if (media && queued) videos.offer(media, ratio!);
  }, [media, queued, ratio]);
  const turn = useSyncExternalStore(
    videos.subscribe,
    () => media !== null && videos.current() === media,
    () => false,
  );
  // Scrolling past must not start a download for every preview on the way.
  useEffect(() => {
    if (!turn) return;
    const timeout = window.setTimeout(() => setSettled(true), 300);
    return () => {
      window.clearTimeout(timeout);
      setSettled(false);
    };
  }, [turn]);
  const poster = src?.replace(/\.mp4$/, ".jpg");
  const play = wants && (!touch || settled);
  const pictured = Boolean(poster) && missing !== poster;
  const label = previewLabel(name, previewFormats[format]);
  return (
    <div
      ref={setMedia}
      className={`shop-preview shop-preview-${format} bg-surface`}
    >
      {pictured ? (
        // The remote preview bucket is configured at runtime, and serves pre-sized posters.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className="w-full h-full object-cover"
          src={poster}
          alt={label}
          width={960}
          height={format === "quadrat" ? 960 : 540}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          // A picture can fail before React listens for it.
          ref={(img) => {
            if (img?.complete && !img.naturalWidth) setMissing(poster);
          }}
          onError={() => setMissing(poster)}
        />
      ) : (
        <span className="grid h-full place-items-center text-sm text-ink-mute">
          Preview coming soon
        </span>
      )}
      {src && play && failed !== src && (
        <video
          className="absolute inset-0 w-full h-full object-cover"
          key={src}
          ref={release}
          autoPlay
          muted
          loop
          playsInline
          src={src}
          // The picture underneath carries the name, unless it is missing.
          aria-label={(!pictured && label) || undefined}
          aria-hidden={!pictured && label ? undefined : true}
          onError={() => setFailed(src)}
        />
      )}
    </div>
  );
}
