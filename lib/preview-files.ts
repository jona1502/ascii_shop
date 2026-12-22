// Which preview files exist, as written by scripts/sync-assets into
// manifest.json beside them. No imports on purpose, so the script and the
// tests can load this file directly.

const formats = ["desktop", "quadrat"] as const;
type Format = (typeof formats)[number];

export type FormatFiles = {
  jpg: string;
  mp4: string;
  av1?: string;
  /** Smaller video for cards, desktop format only. */
  card?: { mp4: string; av1?: string };
  /** AVIF posters in several widths. */
  posters?: { file: string; width: number }[];
};

export type Manifest = {
  version: 1;
  scenes: Record<string, Partial<Record<Format, FormatFiles>>>;
};

export type PreviewMedia = {
  poster: string;
  /** srcset of the AVIF posters. */
  posterSet?: string;
  videos: { src: string; type?: string }[];
  /** Today's files, in case a listed one is missing after all. */
  plain?: PreviewMedia;
};

// Level 4.0 covers both formats; a browser without AV1 takes the next source.
const av1Type = 'video/mp4; codecs="av01.0.08M.08"';

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields =>
  typeof value === "object" && value ? (value as Fields) : {};
// A plain file name: nothing that leaves the folder of the scene.
const name = (value: unknown) =>
  typeof value === "string" && /^[\w-]+(\.[\w-]+)+$/.test(value)
    ? value
    : undefined;

function parseFiles(value: unknown): FormatFiles | undefined {
  const entry = fields(value);
  const jpg = name(entry.jpg);
  const mp4 = name(entry.mp4);
  if (!jpg || !mp4) return undefined;
  const card = fields(entry.card);
  const posters = (Array.isArray(entry.posters) ? entry.posters : []).flatMap(
    (poster) => {
      const { file, width } = fields(poster);
      return name(file) && Number.isInteger(width)
        ? [{ file: file as string, width: width as number }]
        : [];
    },
  );
  const av1 = name(entry.av1);
  const cardMp4 = name(card.mp4);
  const cardAv1 = name(card.av1);
  return {
    jpg,
    mp4,
    ...(av1 && { av1 }),
    ...(cardMp4 && {
      card: { mp4: cardMp4, ...(cardAv1 && { av1: cardAv1 }) },
    }),
    ...(posters.length > 0 && { posters }),
  };
}

/** Takes what is usable; anything else counts as "not there". */
export function parseManifest(data: unknown): Manifest {
  const { version, scenes } = fields(data);
  const result: Manifest = { version: 1, scenes: {} };
  if (version !== 1) return result;
  for (const [slug, entry] of Object.entries(fields(scenes))) {
    for (const format of formats) {
      const files = parseFiles(fields(entry)[format]);
      if (files) (result.scenes[slug] ??= {})[format] = files;
    }
  }
  return result;
}

export function mergeManifest(
  manifest: Manifest,
  slug: string,
  entry: Manifest["scenes"][string],
): Manifest {
  return {
    version: 1,
    scenes: {
      ...manifest.scenes,
      [slug]: { ...manifest.scenes[slug], ...entry },
    },
  };
}

/** `desktop.mp4` becomes `desktop.<checksum>.mp4`, safe to cache for good. */
export function hashedName(file: string, digest: string) {
  return file.replace(/(\.\w+)$/, `.${digest.slice(0, 10)}$1`);
}

export function previewMedia(
  manifest: Manifest,
  root: string,
  slug: string,
  format: Format,
  card = false,
): PreviewMedia {
  const url = (file: string) => `${root}/${slug}/${file}`;
  const plain = {
    poster: url(`${format}.jpg`),
    videos: [{ src: url(`${format}.mp4`) }],
  };
  const files = Object.hasOwn(manifest.scenes, slug)
    ? manifest.scenes[slug][format]
    : undefined;
  if (!files) return plain;
  const video = (card && files.card) || files;
  const posterSet = files.posters
    ?.toSorted((a, b) => a.width - b.width)
    .map(({ file, width }) => `${url(file)} ${width}w`)
    .join(", ");
  return {
    poster: url(files.jpg),
    ...(posterSet && { posterSet }),
    videos: [
      ...(video.av1 ? [{ src: url(video.av1), type: av1Type }] : []),
      { src: url(video.mp4), type: "video/mp4" },
    ],
    plain,
  };
}

/**
 * Keeps the manifest in memory. `load` answers undefined if there is none and
 * throws if it cannot tell; then the last list stays. Only the very first
 * call waits, later ones get the old list while it is read again.
 */
export function createManifestCache(
  load: () => Promise<unknown>,
  { ttl = 300_000, now = Date.now } = {},
) {
  let manifest = parseManifest(undefined);
  let expires = 0;
  let known = false;
  let pending: Promise<void> | undefined;
  async function refresh() {
    try {
      manifest = parseManifest(await load());
    } catch {
      // Try again after the next pause.
    } finally {
      known = true;
      expires = now() + ttl;
      pending = undefined;
    }
  }
  return async () => {
    if (now() >= expires) {
      pending ??= refresh();
      if (!known) await pending;
    }
    return manifest;
  };
}
