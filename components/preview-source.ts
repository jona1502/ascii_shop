export const previewFormats = {
  desktop: "Desktop",
  handy: "Mobile",
  quadrat: "Square",
} as const;

export type PreviewFormat = keyof typeof previewFormats;

export function getPreviewSources(
  slug: string,
): Partial<Record<PreviewFormat, string>> {
  const base = process.env.R2_PUBLIC_URL?.replace(/\/+$/, "");
  const root = base || "/previews";
  return {
    desktop: `${root}/${slug}/desktop.mp4`,
    handy: `${root}/${slug}/handy.mp4`,
    quadrat: `${root}/${slug}/quadrat.mp4`,
  };
}
