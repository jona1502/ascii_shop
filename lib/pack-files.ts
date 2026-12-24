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

/** What a pack contains, grouped by use, for the product page. */
export function packGroups(files: readonly string[]): PackGroup[] {
  const parsed = files.map(parse);
  const known = parsed
    .filter((file) => file.width !== undefined)
    .sort((a, b) => a.width! - b.width! || a.height! - b.height!);
  const sizes = (extension: string) =>
    known
      .filter((file) => file.extension === extension && !file.square)
      .map(({ width, height }) => {
        const size = `${width}x${height}`;
        return sizeNames[size] ?? size;
      });
  const square = (extension: string) =>
    known.some((file) => file.extension === extension && file.square);

  const videos = sizes("mp4");
  const stills = sizes("png");
  const squares = [
    square("mp4") && "Video",
    square("png") && "Still image",
  ].filter((name) => name !== false);
  const others = parsed.length - known.length;
  const groups: PackGroup[] = [];
  if (videos.length)
    groups.push({
      title: "Live wallpaper",
      detail: "Seamless video loop, 60 fps, MP4",
      sizes: videos,
    });
  if (stills.length)
    groups.push({
      title: "Still wallpaper",
      detail: "Image, PNG",
      sizes: stills,
    });
  if (squares.length)
    groups.push({
      title: "Square version",
      detail: "1080x1080",
      sizes: squares,
    });
  if (others)
    groups.push({
      title: "Extras",
      detail: `${others} other file${others > 1 ? "s" : ""}`,
      sizes: [],
    });
  return groups;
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
