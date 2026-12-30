// What a pack contains, read from the file names (<scene>-1920x1080.mp4,
// <scene>-art.png). No imports, so the tests can load this file directly.

const sizeNames: Record<string, string> = {
  "1920x1080": "Full HD",
  "2560x1440": "2K",
  "3440x1440": "Ultrawide",
  "3840x2160": "4K",
};

function parse(file: string) {
  const extension = /\.([a-z0-9]+)$/i.exec(file)?.[1].toLowerCase();
  const match = /-(?:(\d{3,5})x(\d{3,5})|art)\.(?:mp4|png)$/i.exec(file);
  if (!match) return { extension };
  const [, width, height] = match;
  return {
    extension,
    square: !width,
    width: width ? Number(width) : 1080,
    height: height ? Number(height) : 1080,
  };
}

/**
 * The files of the pack of one scene, as `scripts/publish-scene` names them
 * (a test compares the two lists).
 */
export function packFileNames(slug: string) {
  const sizes = Object.keys(sizeNames);
  return [
    ...sizes.map((size) => `-${size}.mp4`),
    ...sizes.map((size) => `-${size}.png`),
    "-art.mp4",
    "-art.png",
  ].map((suffix) => `${slug}${suffix}`);
}

/** Resolution and format of one file, as far as the name tells. */
export function describeFile(file: string) {
  const { extension, width, height } = parse(file);
  return [width && `${width}x${height}`, extension?.toUpperCase()]
    .filter(Boolean)
    .join(" · ");
}

function list(words: string[]): string | undefined {
  return words.length > 1
    ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`
    : words[0];
}

export type PackGroup = { title: string; detail: string; sizes: string[] };

export type PackDownloadGroup = {
  title: string;
  detail: string;
  entries: { label: string; file: string }[];
};

/** The files of a pack, grouped by use, each named by its size. */
export function packDownloads(files: readonly string[]): PackDownloadGroup[] {
  const parsed = files.map((file) => ({ file, ...parse(file) }));
  const known = parsed
    .filter((file) => file.width !== undefined)
    .sort((a, b) => a.width! - b.width! || a.height! - b.height!);
  const sizes = (extension: string) =>
    known
      .filter((file) => file.extension === extension && !file.square)
      .map(({ file, width, height }) => {
        const size = `${width}x${height}`;
        return { label: sizeNames[size] ?? size, file };
      });
  const square = (extension: string, label: string) =>
    known
      .filter((file) => file.extension === extension && file.square)
      .map(({ file }) => ({ label, file }));

  const groups = [
    {
      title: "Live wallpaper",
      detail: "Seamless video loop, 60 fps, MP4",
      entries: sizes("mp4"),
    },
    { title: "Still wallpaper", detail: "Image, PNG", entries: sizes("png") },
    {
      title: "Square version",
      detail: "1080x1080",
      entries: [...square("mp4", "Video"), ...square("png", "Still image")],
    },
  ].filter((group) => group.entries.length);
  const others = parsed.filter((file) => file.width === undefined);
  if (others.length)
    groups.push({
      title: "Extras",
      detail: `${others.length} other file${others.length > 1 ? "s" : ""}`,
      entries: others.map(({ file }) => ({ label: file, file })),
    });
  return groups;
}

/** What a pack contains, grouped by use, for the product page. */
export function packGroups(files: readonly string[]): PackGroup[] {
  return packDownloads(files).map(({ title, detail, entries }) => ({
    title,
    detail,
    // Other files are only counted on the product page.
    sizes: title === "Extras" ? [] : entries.map(({ label }) => label),
  }));
}

/** The pack in a few words for a card, e.g. "Video and still · up to 4K". */
export function packHighlights(files: readonly string[]) {
  const known = files.map(parse).filter((file) => file.width !== undefined);
  const has = (extension: string) =>
    known.some((file) => file.extension === extension);
  const kinds = list(
    [has("mp4") && "video", has("png") && "still"].filter(
      (kind) => kind !== false,
    ),
  );
  if (!kinds) return "";
  const label = kinds[0].toUpperCase() + kinds.slice(1);
  const largest = known
    .filter((file) => !file.square)
    .sort((a, b) => b.width! - a.width! || b.height! - a.height!)[0];
  if (!largest) return label;
  const size = `${largest.width}x${largest.height}`;
  return `${label} · up to ${sizeNames[size] ?? size}`;
}
