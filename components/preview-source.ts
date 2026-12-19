export const previewFormats = {
  desktop: "Desktop",
  handy: "Handy",
  quadrat: "Quadrat",
} as const;

export type PreviewFormat = keyof typeof previewFormats;

export function getPreviewSources(
  slug: string,
): Partial<Record<PreviewFormat, string>> {
  const base = process.env.R2_PUBLIC_URL?.replace(/\/+$/, "");
  if (!base) return {};
  return {
    desktop: `${base}/${slug}/desktop.mp4`,
    handy: `${base}/${slug}/handy.mp4`,
    quadrat: `${base}/${slug}/quadrat.mp4`,
  };
}
