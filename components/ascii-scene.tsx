"use client";

import { useEffect, useRef } from "react";

const palettes: Record<string, [string, string, string]> = {
  aurora: ["#29584d", "#55c78f", "#cbfcae"],
  campfire: ["#51382b", "#da7540", "#ffcb74"],
  underwater: ["#194454", "#29859d", "#6cedd6"],
  waves: ["#27557a", "#50a6b0", "#b8efd5"],
  cologne: ["#494570", "#8278c9", "#dcc398"],
  cologne_day: ["#535f76", "#81b4c3", "#f7e7b6"],
  bielefeld: ["#51496d", "#99789c", "#e7bbab"],
  nyc: ["#3a4270", "#726bcc", "#fdce8d"],
  fc_koeln: ["#572f35", "#ae414d", "#f9ad93"],
  arminia: ["#254065", "#4f78bd", "#b2cbff"],
};

function density(
  x: number,
  y: number,
  seed: number,
  slug: string,
  noise: number,
) {
  const ridges =
    Math.sin(x * 13 + seed) * 0.054 +
    Math.sin(x * 31 + 1) * 0.035 +
    Math.cos(x * 57) * 0.026;
  switch (slug) {
    case "aurora": {
      const ribbon =
        0.25 + Math.sin(x * 7 - 2) * 0.15 + Math.sin(x * 13) * 0.036;
      const threads = 0.42 + Math.sin(x * 197 + y * 18) * 0.22 + noise * 0.56;
      const light = Math.max(0, 1 - Math.abs(y - ribbon) * 4.8) * threads;
      const mirror = Math.max(0, 0.13 - Math.abs(y - 1 + ribbon) * 0.8);
      return y > 0.67 + ridges && y < 0.85
        ? 0.1 + noise * 0.32
        : Math.max(light, y > 0.85 ? mirror : noise > 0.982 ? 0.46 : 0.02);
    }
    case "campfire": {
      const flame =
        (1 - y) * 2.4 + Math.abs(x - 0.52 + Math.sin(y * 33) * 0.043) * 4.8;
      if (y > 0.79 + ridges * 0.7) return 0.14 + noise * 0.23;
      return flame < 1 ? 1 - flame + noise * 0.67 : noise > 0.986 ? 0.56 : 0.02;
    }
    case "underwater":
    case "waves":
      return (
        0.06 +
        Math.max(0, Math.sin(x * 22 + y * 30 + ridges * 22) - 0.2) *
          (0.2 + y * 0.5) +
        noise * 0.16
      );
    default: {
      if (y > 0.86) return 0.12 + noise * 0.24;
      const building = Math.floor(x * 19);
      const roof = 0.34 + Math.sin(building * 44.12 + seed) * 0.25;
      const window =
        Math.floor(x * 113) % 3 === 1 && Math.floor(y * 39) % 3 === 1;
      return y > roof && (x * 19) % 1 < 0.83
        ? window
          ? 0.68 + noise * 0.28
          : 0.13 + noise * 0.22
        : noise > 0.975
          ? 0.49
          : 0.025;
    }
  }
}

export function AsciiScene({ slug }: { slug: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const colors = palettes[slug] ?? palettes.aurora;
    const seed = [...slug].reduce(
      (sum, character) => sum + character.charCodeAt(0),
      0,
    );
    const glyphs = "··.:+*#@";

    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * pixelRatio;
      canvas.height = height * pixelRatio;
      context.scale(pixelRatio, pixelRatio);
      const step = Math.max(6, Math.floor(width / 145));
      context.font = `${step + 1}px monospace`;
      context.textBaseline = "top";
      for (let row = 0; row * (step + 2) < height; row++) {
        for (let column = 0; column * step < width; column++) {
          const rand =
            Math.sin(row * 127.1 + column * 311.7 + seed) * 43758.5453;
          const noise = rand - Math.floor(rand);
          const light = density(
            (column * step) / width,
            (row * (step + 2)) / height,
            seed,
            slug,
            noise,
          );
          if (light < 0.09 && noise < 0.82) continue;
          context.globalAlpha = Math.min(1, 0.2 + light);
          context.fillStyle = colors[light > 0.69 ? 2 : light > 0.36 ? 1 : 0];
          context.fillText(
            glyphs[
              Math.min(glyphs.length - 1, Math.floor(light * glyphs.length))
            ],
            column * step,
            row * (step + 2),
          );
        }
      }
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [slug]);

  return <canvas className="shop-ascii" ref={ref} aria-hidden="true" />;
}
