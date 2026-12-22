export const previewFormats = {
  desktop: "Desktop",
  quadrat: "Square",
} as const;

export type PreviewFormat = keyof typeof previewFormats;

/** The preview bucket, or the local files of development. */
export function previewRoot() {
  return process.env.R2_PUBLIC_URL?.replace(/\/+$/, "") || "/previews";
}

export function getPreviewSources(
  slug: string,
): Partial<Record<PreviewFormat, string>> {
  const root = previewRoot();
  return {
    desktop: `${root}/${slug}/desktop.mp4`,
    quadrat: `${root}/${slug}/quadrat.mp4`,
  };
}
