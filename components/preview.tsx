"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { PreviewMedia } from "@/lib/preview-files";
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
      video.replaceChildren();
      video.load();
    });
}

/** A preview across the page or its column, as on the product page. */
const largeSizes =
  "(width < 1024px) calc(100vw - 32px), (width < 1280px) 579px, 46vw";

export function Preview({
  name,
  media: files,
  format = "desktop",
  hover = false,
  priority = false,
  sizes = largeSizes,
  onMissing,
}: {
  /** Scene name. Leave it out where the preview is decoration. */
  name?: string;
  media?: PreviewMedia;
  format?: PreviewFormat;
  hover?: boolean;
  /** The first large picture of the page: loaded at once, not lazily. */
  priority?: boolean;
  /** Rendered width, to pick the poster. */
  sizes?: string;
  /** Called when there is no picture to show after all. */
  onMissing?: () => void;
}) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [ratio, setRatio] = useState<number>();
  const [frugal, setFrugal] = useState(false);
  const [settled, setSettled] = useState(false);
  const [engaged, setEngaged] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [touch, setTouch] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [missing, setMissing] = useState<string>();
  // Listed files that turned out to be missing: today's files take over.
  const [outdated, setOutdated] = useState<string>();
  const paused = useAnimationsPaused();
  const media = files?.plain && outdated === files.poster ? files.plain : files;
  const poster = media?.poster;
  const video = media?.videos.at(-1)?.src;
  useEffect(() => {
    if (!box) return;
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
    observer.observe(box);
    const card = box.closest("a") ?? box;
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
  }, [box]);
  // Whether this preview would play if it were the only one.
  const wants =
    Boolean(video) &&
    allowed &&
    !paused &&
    !frugal &&
    ratio !== undefined &&
    (!hover || touch || engaged);
  const queued = touch && wants;
  useEffect(() => {
    if (box && queued) return () => videos.withdraw(box);
  }, [box, queued]);
  useEffect(() => {
    if (box && queued) videos.offer(box, ratio!);
  }, [box, queued, ratio]);
  const turn = useSyncExternalStore(
    videos.subscribe,
    () => box !== null && videos.current() === box,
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
  const play = wants && (!touch || settled);
  const pictured = Boolean(poster) && missing !== poster;
  const label = previewLabel(name, previewFormats[format]);
  function lose(remember: (file: string) => void, file: string) {
    if (media?.plain) setOutdated(media.poster);
    else {
      remember(file);
      if (remember === setMissing) onMissing?.();
    }
  }
  return (
    <div
      ref={setBox}
      className={`shop-preview shop-preview-${format} bg-surface`}
    >
      {pictured ? (
        // `contents` keeps the image in the box as if there were no picture.
        <picture className="contents" key={poster}>
          {media!.posterSet && (
            <source
              type="image/avif"
              srcSet={media!.posterSet}
              sizes={sizes}
            />
          )}
          {/* The preview bucket is configured at runtime, and serves pre-sized posters. */}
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
              if (img?.complete && img.currentSrc && !img.naturalWidth)
                lose(setMissing, poster!);
            }}
            onError={() => lose(setMissing, poster!)}
          />
        </picture>
      ) : (
        <span className="grid h-full place-items-center text-sm text-ink-mute">
          Preview coming soon
        </span>
      )}
      {play && failed !== video && (
        <video
          className="absolute inset-0 w-full h-full object-cover"
          key={video}
          ref={release}
          autoPlay
          muted
          loop
          playsInline
          // The picture underneath carries the name, unless it is missing.
          aria-label={(!pictured && label) || undefined}
          aria-hidden={!pictured && label ? undefined : true}
        >
          {media!.videos.map(({ src, type }) => (
            <source
              key={src}
              src={src}
              type={type}
              // The browser tries them in order; the last one failing is final.
              onError={
                src === video ? () => lose(setFailed, video!) : undefined
              }
            />
          ))}
        </video>
      )}
    </div>
  );
}
