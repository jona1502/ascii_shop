"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { mono } from "@/app/fonts";
import { motion as choice, MotionToggle } from "./motion-toggle";

const ramp = " .:-=+*#%@";
const title = "ascii_shop";

function drawHero(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const style = getComputedStyle(canvas);
  const ink = style.getPropertyValue("--color-ink");
  const faint = style.getPropertyValue("--color-ink-faint");
  const family = mono.style.fontFamily;
  let cols = 0,
    rows = 0,
    dx = 0,
    dy = 0;
  let mask = new Uint8ClampedArray(0);
  let visible = false,
    raf = 0,
    elapsed = 0,
    last = 0;
  const start = performance.now();

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    // Sample a bold wordmark once at character resolution.
    cols = Math.max(108, Math.min(280, Math.round(width / 7)));
    rows = Math.round(height / ((1.42 * width) / cols));
    dx = width / cols;
    dy = height / rows;
    const stencil = document.createElement("canvas");
    stencil.width = cols;
    stencil.height = rows;
    const c = stencil.getContext("2d")!;
    const size = Math.min(cols * 0.14, rows * 0.69);
    c.font = "800 " + size + "px " + family;
    c.textAlign = "center";
    const bounds = c.measureText(title);
    c.fillText(
      title,
      cols / 2,
      (rows +
        bounds.actualBoundingBoxAscent -
        bounds.actualBoundingBoxDescent) /
        2,
    );
    mask = c.getImageData(0, 0, cols, rows).data;
    ctx.font = "600 " + dx * 1.6 + "px " + family;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (visible) paint(performance.now());
  }
  function paint(now: number) {
    const progress =
      motion.matches || choice.paused()
        ? 1
        : Math.min(1, (now - start) / 1000);
    const t = motion.matches ? 0 : elapsed / 3000;
    ctx.clearRect(0, 0, cols * dx, rows * dy);
    for (let y = 0; y < rows; y++) {
      const v = y / rows;
      const wave = Math.sin(v * 9 + t);
      for (let x = 0; x < cols; x++) {
        const u = x / cols;
        const alpha = mask[(y * cols + x) * 4 + 3] / 255;
        const seed = ((x * 149 + y * 239 + x * y * 43) % 997) / 997;
        const flow =
          (Math.sin(u * 13 + wave * 2 + t) +
            Math.cos(v * 10 + u * 5 - t) +
            Math.sin(u * 25 - v * 12 + t * 0.7)) /
            6 +
          0.5;
        const letter = alpha > 0.26;
        let level = letter
          ? Math.round(6 + seed * 3)
          : Math.floor((flow + seed * 0.25) * 4);
        if (letter && seed > progress)
          level = Math.floor(Math.random() * ramp.length);
        if (!level) continue;
        ctx.fillStyle = letter ? ink : faint;
        ctx.globalAlpha = letter
          ? Math.min(1, alpha + 0.12)
          : (0.16 + 0.42 * flow) * Math.min(1, v * 7, (1 - v) * 7);
        ctx.fillText(ramp[level], (x + 0.5) * dx, (y + 0.5) * dy);
      }
    }
    ctx.globalAlpha = 1;
  }
  function tick(now: number) {
    if (now - last >= 1000 / 30) {
      elapsed += Math.min(now - last, 80);
      last = now;
      paint(now);
    }
    raf = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(raf);
    if (!visible || document.hidden) return;
    // Paused by the visitor: the frame stays where it stopped.
    if (motion.matches || choice.paused()) paint(performance.now());
    else raf = requestAnimationFrame(tick);
  }
  const sizeObserver = new ResizeObserver(resize);
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  const leaveChoice = choice.subscribe(sync);
  resize();
  sizeObserver.observe(canvas);
  observer.observe(canvas);
  motion.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  return () => {
    cancelAnimationFrame(raf);
    leaveChoice();
    observer.disconnect();
    sizeObserver.disconnect();
    motion.removeEventListener("change", sync);
    document.removeEventListener("visibilitychange", sync);
  };
}

export function Hero({
  target,
}: {
  /**
   * Scene the second button points at. Without one (no live scene) both
   * buttons are left out: "#new" would lead nowhere.
   */
  target?: { slug: string; name: string; featured: boolean };
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let active = true;
    const canvas = ref.current!;
    void document.fonts
      .load("800 32px " + mono.style.fontFamily)
      .catch(() => [])
      .then(() => {
        if (active) cleanup = drawHero(canvas);
      });
    return () => {
      active = false;
      cleanup?.();
    };
  }, []);
  return (
    <section className="wrap flex min-h-[70svh] flex-col items-center justify-center gap-6 py-12 text-center">
      <h1 className="sr-only">{title}</h1>
      <canvas
        ref={ref}
        aria-hidden="true"
        className="block h-[clamp(192px,40svh,640px)] w-full max-w-[2400px]"
      />
      <p className="text-lg text-ink-mute">
        Animated ASCII wallpapers for your desktop.
      </p>
      {target && (
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="#new" className="btn max-sm:px-4">
            Browse the shop
          </Link>
          <Link
            href={`/product/${target.slug}`}
            className="btn-secondary max-sm:px-4"
          >
            {target.featured ? "Featured" : "New"}: {target.name}
          </Link>
        </div>
      )}
      <MotionToggle />
    </section>
  );
}
