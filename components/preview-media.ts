import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  createManifestCache,
  previewMedia,
  type PreviewMedia,
} from "@/lib/preview-files";
import { previewRoot, type PreviewFormat } from "./preview-source";

// The list scripts/sync-assets writes beside the files it has made. Read by
// the server only, so a visitor never asks for a file that is not there.
async function readManifest(): Promise<unknown> {
  const root = previewRoot();
  if (root === "/previews") {
    try {
      const file = join(process.cwd(), "public", "previews", "manifest.json");
      return JSON.parse(await readFile(file, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
  }
  const response = await fetch(`${root}/manifest.json`, {
    cache: "no-store",
    signal: AbortSignal.timeout(2000),
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`Preview manifest: ${response.status}`);
  return response.json();
}

const manifest = createManifestCache(readManifest);

/** The files to show for a scene; `card` asks for the small video. */
export async function loadPreviews() {
  const known = await manifest();
  return (
    slug: string,
    format: PreviewFormat = "desktop",
    card = false,
  ): PreviewMedia =>
    previewMedia(known, previewRoot(), slug, format, card);
}
