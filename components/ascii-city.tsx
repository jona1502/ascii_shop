"use client";

import { useEffect, useRef } from "react";
import { mono } from "@/app/fonts";
import { motion as choice } from "./motion-toggle";

/**
 * Animated ASCII city skyline. Fills its parent element completely
 * (the parent must have a size and position: relative).
 * Decorative only: rendered with aria-hidden.
 */

// Tones map to the design grays: 1 = ink-faint, 2 = ink-mute, 3 = ink.
const toneVars = ["", "--color-ink-faint", "--color-ink-mute", "--color-ink"];
const SEED = 0x5ca1ab1e;
// A cell is this many times taller than wide.
const ASPECT = 1.5;

type Rand = () => number;

interface Win {
  x: number;
  y: number;
  len: number;
  on: boolean;
  // Time (ms) of the next on/off switch, and the glyph level on screen.
  next: number;
  shown: number;
}
// Blinking rooftop light, twinkling star.
interface Blink {
  x: number;
  y: number;
  phase: number;
  rate: number;
}
interface Lane {
  y: number;
  dir: number;
  speed: number;
  span: number;
  cars: { p: number; text: string }[];
}
interface Scene {
  cols: number;
  rows: number;
  street: number;
  ch: string[];
  tone: Uint8Array;
  wins: Win[];
  lights: Blink[];
  stars: Blink[];
  lanes: Lane[];
}
interface Layer {
  tone: number;
  hMin: number;
  hMax: number;
  wMin: number;
  wMax: number;
  live: boolean;
  dots: number;
}

// Back to front: faint far skyline, mute mid skyline, ink front skyline.
const layers: Layer[] = [
  { tone: 1, hMin: 0.18, hMax: 0.5, wMin: 7, wMax: 17, live: false, dots: 0.3 },
  {
    tone: 2,
    hMin: 0.14,
    hMax: 0.54,
    wMin: 5,
    wMax: 13,
    live: false,
    dots: 0.5,
  },
  { tone: 3, hMin: 0.12, hMax: 0.58, wMin: 5, wMax: 13, live: true, dots: 0 },
];

function mulberry32(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const carStyles = ["=o>", "=oo>", "[=o>", "[===]>"];
const mirrorMap: Record<string, string> = { ">": "<", "[": "]", "]": "[" };
function mirror(text: string) {
  return [...text]
    .reverse()
    .map((c) => mirrorMap[c] ?? c)
    .join("");
}

function put(s: Scene, x: number, y: number, c: string, tone: number) {
  if (x < 0 || y < 0 || x >= s.cols || y >= s.rows) return;
  s.ch[y * s.cols + x] = c;
  s.tone[y * s.cols + x] = c === " " ? 0 : tone;
}

function addMoon(s: Scene) {
  const rx = Math.max(3, Math.min(8, Math.round(s.cols * 0.06)));
  const ry = rx / ASPECT;
  const cx = Math.round(s.cols * 0.76);
  const cy = Math.round(s.rows * 0.15 + ry + 1);
  for (let y = Math.floor(cy - ry * 1.7); y <= Math.ceil(cy + ry * 1.7); y++) {
    for (
      let x = Math.floor(cx - rx * 1.7);
      x <= Math.ceil(cx + rx * 1.7);
      x++
    ) {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      const d = Math.hypot(nx, ny);
      if (d <= 1) {
        // A crescent: the disc minus a shifted shadow disc.
        const v = Math.hypot(nx + 0.55, ny) - 0.88;
        if (v > 0) put(s, x, y, v > 0.35 ? "@" : v > 0.18 ? "%" : "#", 3);
        else if ((x + y) % 2 === 0) put(s, x, y, ".", 1);
      } else if (d < 1.6 && (x * 7 + y * 13) % 5 === 0) {
        put(s, x, y, ":", 1);
      }
    }
  }
}

// Outlined building: '_' roof edge, '|' walls, windows on a grid.
function addBody(
  s: Scene,
  rand: Rand,
  x0: number,
  w: number,
  top: number,
  bottom: number,
  layer: Layer,
) {
  const { tone } = layer;
  put(s, x0, top, " ", tone);
  put(s, x0 + w - 1, top, " ", tone);
  for (let i = 1; i < w - 1; i++) put(s, x0 + i, top, "_", tone);
  for (let y = top + 1; y <= bottom; y++) {
    put(s, x0, y, "|", tone);
    put(s, x0 + w - 1, y, "|", tone);
    for (let i = 1; i < w - 1; i++) put(s, x0 + i, y, " ", tone);
  }
  const len = w >= 9 && rand() < 0.4 ? 2 : 1;
  for (let y = top + 2; y <= bottom - 3; y += 2) {
    for (let x = x0 + 2; x + len <= x0 + w - 2; x += len + 1) {
      if (layer.live) {
        s.wins.push({
          x,
          y,
          len,
          on: rand() < 0.45,
          next: rand() * 9000,
          shown: 0,
        });
      } else if (rand() < layer.dots) {
        for (let i = 0; i < len; i++)
          put(s, x + i, y, rand() < 0.5 ? ":" : ".", tone);
      }
    }
  }
  if (layer.live && w >= 7 && rand() < 0.6) {
    const cx = x0 + (w >> 1);
    put(s, cx - 1, bottom, "[", 2);
    put(s, cx + 1, bottom, "]", 2);
  }
}

function addRoof(
  s: Scene,
  rand: Rand,
  x0: number,
  w: number,
  top: number,
  layer: Layer,
  kind: number,
) {
  const { tone } = layer;
  const cx = x0 + (w >> 1);
  const kmax = Math.max(3, Math.min(8, Math.round(s.rows * 0.07)));
  const pole = (from: number) => {
    const k = 3 + Math.floor(rand() * (kmax - 2));
    for (let i = from; i < k; i++) put(s, cx, top - i, "|", tone);
    if (layer.live) {
      s.lights.push({
        x: cx,
        y: top - k,
        phase: rand() * 6.28,
        rate: 2 + rand() * 2,
      });
    } else {
      put(s, cx, top - k, "+", tone);
    }
    if (k >= 5) {
      put(s, cx - 1, top - 2, "-", tone);
      put(s, cx, top - 2, "+", tone);
      put(s, cx + 1, top - 2, "-", tone);
    }
  };
  if (kind === 0) {
    pole(1);
  } else if (kind === 1) {
    put(s, cx - 1, top - 1, "/", tone);
    put(s, cx, top - 1, "_", tone);
    put(s, cx + 1, top - 1, "\\", tone);
    put(s, cx, top - 2, "^", tone);
    pole(3);
  } else if (kind === 2 && w >= 7) {
    put(s, cx - 1, top - 1, "|", tone);
    put(s, cx + 1, top - 1, "|", tone);
    put(s, cx - 1, top - 2, "[", tone);
    put(s, cx, top - 2, "#", tone);
    put(s, cx + 1, top - 2, "]", tone);
    put(s, cx - 1, top - 3, "/", tone);
    put(s, cx, top - 3, "^", tone);
    put(s, cx + 1, top - 3, "\\", tone);
  } else if (kind === 3 && w >= 9) {
    const hs = 2 + Math.floor(rand() * 3);
    const small = { ...layer, live: false, dots: 0 };
    addBody(s, rand, x0 + 2, w - 4, top - hs, top, small);
    if (rand() < 0.6) addRoof(s, rand, x0 + 2, w - 4, top - hs, layer, 0);
  }
}

function buildScene(cols: number, rows: number): Scene {
  const rand = mulberry32(SEED);
  const s: Scene = {
    cols,
    rows,
    street: rows - 3,
    ch: new Array<string>(cols * rows).fill(" "),
    tone: new Uint8Array(cols * rows),
    wins: [],
    lights: [],
    stars: [],
    lanes: [],
  };
  addMoon(s);
  const ground = s.street - 1;
  for (const layer of layers) {
    const wMax = Math.max(
      layer.wMin,
      Math.min(layer.wMax, Math.round(cols * 0.2) | 1),
    );
    let x = -1 - Math.floor(rand() * 4);
    while (x < cols) {
      const w =
        layer.wMin + 2 * Math.floor(rand() * ((wMax - layer.wMin) / 2 + 1));
      // Taller towards the middle, with the odd skyscraper.
      const bell =
        0.55 + 0.45 * Math.exp(-(((x + w / 2) / cols - 0.5) ** 2) / 0.1);
      let f = layer.hMin + (layer.hMax - layer.hMin) * rand() * bell;
      if (rand() < 0.12) f = layer.hMax * (0.88 + rand() * 0.12);
      const top = Math.max(2, ground - Math.max(6, Math.round(rows * f)));
      addBody(s, rand, x, w, top, ground, layer);
      const kind = Math.floor(rand() * 7);
      if (kind < 4) addRoof(s, rand, x, w, top, layer, kind);
      x +=
        w -
        (rand() < 0.2 ? 1 : 0) +
        (rand() < 0.45 ? 1 + Math.floor(rand() * 2) : 0);
    }
  }
  // Street: curb line and street lamps.
  for (let x = 0; x < cols; x++) put(s, x, s.street, "=", 3);
  for (
    let x = 4 + Math.floor(rand() * 6);
    x < cols;
    x += 12 + Math.floor(rand() * 8)
  ) {
    put(s, x, s.street - 1, "|", 2);
    put(s, x, s.street - 2, "|", 2);
    put(s, x, s.street - 3, "o", 2);
  }
  // Stars only where the sky is empty.
  const count = Math.round((cols * rows) / 90);
  for (let i = 0; i < count; i++) {
    const x = Math.floor(rand() * cols);
    const y = Math.floor(rand() * rows * 0.6);
    if (s.ch[y * cols + x] === " ") {
      s.stars.push({ x, y, phase: rand() * 6.28, rate: 0.6 + rand() * 1.6 });
    }
  }
  // Two traffic lanes, one per direction, evenly spaced so cars never overlap.
  const n = Math.max(1, Math.floor(cols / 20));
  const spacing = Math.ceil((cols + 20) / n);
  [1, -1].forEach((dir, i) => {
    const cars = [];
    for (let k = 0; k < n; k++) {
      const text = carStyles[Math.floor(rand() * carStyles.length)];
      cars.push({
        p: k * spacing + rand() * (spacing - 11),
        text: dir > 0 ? text : mirror(text),
      });
    }
    s.lanes.push({
      y: s.street + 1 + i,
      dir,
      speed: i ? 4.5 : 6.5,
      span: n * spacing,
      cars,
    });
  });
  return s;
}

function drawCity(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const layer = document.createElement("canvas");
  const lctx = layer.getContext("2d")!;
  const style = getComputedStyle(canvas);
  const colors = toneVars.map((name) =>
    name ? style.getPropertyValue(name).trim() : "",
  );
  const family = mono.style.fontFamily;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const rand = mulberry32(SEED ^ 0x9e3779b9);
  const pointer = { x: -1000, y: -1000 };
  let scene: Scene | null = null;
  let cols = 0,
    rows = 0,
    dx = 0,
    dy = 0;
  let visible = false,
    raf = 0,
    elapsed = 0,
    last = 0;

  // Glyph level of a window: 0 off, 1 on, 2 lit by the pointer.
  function level(w: Win) {
    const dist = Math.hypot(
      (w.x + w.len / 2) * dx - pointer.x,
      (w.y + 0.5) * dy - pointer.y,
    );
    return dist < dx * 9 ? 2 : w.on ? 1 : 0;
  }
  function drawWindow(w: Win) {
    w.shown = level(w);
    const x = w.x * dx;
    const y = w.y * dy;
    lctx.clearRect(x - 0.5, y, w.len * dx + 1, dy);
    lctx.fillStyle = colors[w.shown ? 3 : 1];
    lctx.fillText(
      ".#@"[w.shown].repeat(w.len),
      x + (w.len * dx) / 2,
      y + dy / 2,
    );
  }
  // Static layer: skyline, moon, street and windows. Redrawn on resize;
  // a window is redrawn alone when it switches.
  function paintStatic() {
    if (!scene) return;
    lctx.clearRect(0, 0, cols * dx, rows * dy);
    for (let tone = 1; tone < 4; tone++) {
      lctx.fillStyle = colors[tone];
      for (let i = 0; i < scene.ch.length; i++) {
        if (scene.tone[i] !== tone) continue;
        lctx.fillText(
          scene.ch[i],
          ((i % cols) + 0.5) * dx,
          (Math.floor(i / cols) + 0.5) * dy,
        );
      }
    }
    scene.wins.forEach(drawWindow);
  }
  function glyphs(str: string, x: number, y: number, tone: number) {
    ctx.fillStyle = colors[tone];
    ctx.fillText(str, (x + str.length / 2) * dx, (y + 0.5) * dy);
  }
  function update(dt: number) {
    if (!scene) return;
    for (const w of scene.wins) {
      if (elapsed >= w.next) {
        w.on = rand() < 0.45;
        w.next = elapsed + 3000 + rand() * 14000;
      }
      if (w.shown !== level(w)) drawWindow(w);
    }
    for (const lane of scene.lanes) {
      for (const car of lane.cars) {
        car.p = (car.p + (lane.speed * dt) / 1000) % lane.span;
      }
    }
  }
  function paint() {
    if (!scene) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
    const t = motion.matches ? 0 : elapsed / 1000;
    for (const light of scene.lights) {
      const on = Math.sin(t * light.rate + light.phase) > 0.2;
      glyphs(on ? "*" : ".", light.x, light.y, on ? 3 : 1);
    }
    for (const star of scene.stars) {
      const v = Math.sin(t * star.rate + star.phase);
      // Stars near the pointer brighten.
      const near = Math.hypot(
        (star.x + 0.5) * dx - pointer.x,
        (star.y + 0.5) * dy - pointer.y,
      );
      const base = v > 0.8 ? 3 : v > 0.2 ? 2 : v > -0.4 ? 1 : 0;
      const level = Math.min(3, base + (near < dx * 12 ? 2 : 0));
      if (level) glyphs(".+*"[level - 1], star.x, star.y, level > 2 ? 2 : 1);
    }
    // A plane crossing the sky now and then.
    const px = motion.matches ? cols * 0.3 : ((t * 4) % (cols + 60)) - 30;
    const py = Math.round(rows * 0.08) + 1;
    glyphs("--", px, py, 2);
    glyphs(Math.sin(t * 5) > 0 ? "*" : "+", px + 2, py, 3);
    glyphs("--", px + 3, py, 2);
    scene.lanes.forEach((lane, i) => {
      for (const car of lane.cars) {
        const x =
          lane.dir > 0 ? car.p - 10 : cols + 10 - car.p - car.text.length;
        glyphs(car.text, Math.round(x), lane.y, i ? 2 : 3);
      }
    });
  }
  function tick(now: number) {
    if (now - last >= 1000 / 30) {
      const dt = Math.min(now - last, 80);
      elapsed += dt;
      last = now;
      update(dt);
      paint();
    }
    raf = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(raf);
    if (!visible || document.hidden) return;
    // Reduced motion or paused: one static frame, no loop.
    if (motion.matches || choice.paused()) {
      pointer.x = pointer.y = -1000;
      update(0);
      paint();
    } else raf = requestAnimationFrame(tick);
  }
  function move(e: PointerEvent) {
    if (motion.matches || choice.paused()) return;
    const rect = canvas.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;
    pointer.x = inside ? e.clientX - rect.left : -1000;
    pointer.y = inside ? e.clientY - rect.top : -1000;
  }
  function leave() {
    pointer.x = pointer.y = -1000;
  }
  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = layer.width = Math.round(width * ratio);
    canvas.height = layer.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    lctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const nextCols = Math.max(36, Math.min(220, Math.round(width / 8)));
    const nextRows = Math.max(
      24,
      Math.round(height / ((width / nextCols) * ASPECT)),
    );
    dx = width / nextCols;
    dy = height / nextRows;
    // Only regenerate on a real grid change, so resize jitter keeps the city.
    if (nextCols !== cols || nextRows !== rows) {
      cols = nextCols;
      rows = nextRows;
      scene = buildScene(cols, rows);
    }
    const font = "500 " + dx * 1.6 + "px " + family;
    for (const c of [ctx, lctx]) {
      c.font = font;
      c.textAlign = "center";
      c.textBaseline = "middle";
    }
    paintStatic();
    paint();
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
  // On window, so the effect works even when other content overlays the art.
  window.addEventListener("pointermove", move);
  document.documentElement.addEventListener("pointerleave", leave);
  return () => {
    cancelAnimationFrame(raf);
    leaveChoice();
    observer.disconnect();
    sizeObserver.disconnect();
    motion.removeEventListener("change", sync);
    document.removeEventListener("visibilitychange", sync);
    window.removeEventListener("pointermove", move);
    document.documentElement.removeEventListener("pointerleave", leave);
  };
}

export function AsciiCity({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let active = true;
    const canvas = ref.current!;
    void document.fonts
      .load("500 32px " + mono.style.fontFamily)
      .catch(() => [])
      .then(() => {
        if (active) cleanup = drawCity(canvas);
      });
    return () => {
      active = false;
      cleanup?.();
    };
  }, []);
  return (
    <div aria-hidden="true" className={className}>
      <canvas ref={ref} className="absolute inset-0 block h-full w-full" />
    </div>
  );
}
