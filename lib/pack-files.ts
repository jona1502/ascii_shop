// What a pack contains, read from the file names (<scene>-1920x1080.mp4,
// <scene>-art.png). No imports, so the tests can load this file directly.

const sizeNames: Record<string, string> = {
  "1920x1080": "FHD",
  "2560x1440": "2K",
  "3440x1440": "ultrawide",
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

function list(words: string[]) {
  return words.length > 1
    ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`
    : words[0];
}

/** One line about the pack, e.g. "Desktop video in FHD and 4K · Square video". */
export function packSummary(files: readonly string[]) {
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
  const others = parsed.length - known.length;
  const parts: string[] = [];
  if (videos.length) parts.push(`Desktop video in ${list(videos)}`);
  if (square("mp4")) parts.push("Square video");
  if (stills.length) {
    const all = square("png") ? [...stills, "square"] : stills;
    parts.push(`Still image${all.length > 1 ? "s" : ""} in ${list(all)}`);
  } else if (square("png")) parts.push("Square still image");
  if (others) parts.push(`${others} other file${others > 1 ? "s" : ""}`);
  return parts.join(" · ");
}

/** Properties all scene videos share (README, "Produkte"). */
export function videoNote(files: readonly string[]) {
  return files.some((file) => parse(file).extension === "mp4")
    ? "Videos: H.264, 60 fps, 12 second seamless loop"
    : undefined;
}
