// Pure rules for the scene descriptions that the upload command leaves in the
// private bucket under `new-scenes/<slug>.json`. No `@/` imports, so the tests
// load this file directly.
import {
  formatEuroInput,
  parseSceneInput,
  slugError,
  type SceneInput,
} from "./catalog-admin.ts";
import { isValidFileKey } from "./catalog-import.ts";
import { contentTypeForKey, maxUploadBytes } from "./catalog-upload.ts";
import { customScenePrefix } from "./custom-order-rules.ts";

export const importPrefix = "new-scenes/";
export const maxDescriptionBytes = 64 * 1024;
export const maxImportFiles = 50;

export type ImportFile = { name: string; size: number };
export type SceneDescription =
  | { ok: true; scene: SceneInput; files: ImportFile[] }
  | { ok: false; reason: string };

export function importKey(slug: string) {
  return `${importPrefix}${slug}.json`;
}

/**
 * The `<name>` of a `new-scenes/<name>.json` key, else null. The name is not
 * checked here: parseSceneDescription says what is wrong with it.
 */
export function importName(key: string) {
  if (!key.startsWith(importPrefix)) return null;
  const name = /^([^/]+)\.json$/.exec(key.slice(importPrefix.length))?.[1];
  // Private packages of custom orders are no new scenes.
  return !name || name.startsWith(customScenePrefix) ? null : name;
}

const fields = [
  "version",
  "slug",
  "name",
  "description",
  "category",
  "price",
  "files",
];

/** An object with no other keys than the given ones. */
function record(value: unknown, keys: readonly string[]) {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.includes(key))
    ? (value as Record<string, unknown>)
    : null;
}

const invalid = (reason: string) => ({ ok: false as const, reason });

/**
 * The status an imported scene gets, from the request's `publish` field: a
 * draft unless it is `true`. Null for anything that is not a boolean.
 */
export function importStatus(publish: unknown) {
  if (publish === undefined || publish === false) return "DRAFT";
  return publish === true ? "LIVE" : null;
}

/**
 * Parses the description stored for `slug`. The scene fields go through the
 * same rules as the admin's scene form; whether the category exists and the
 * files are in storage is checked by the caller.
 */
export function parseSceneDescription(
  text: string,
  slug: string,
): SceneDescription {
  const badSlug = slugError(slug);
  if (badSlug) return invalid(`Unusable object name. ${badSlug}`);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return invalid("Not valid JSON.");
  }
  const body = record(data, fields);
  if (!body) return invalid("Not a scene description, or unknown fields.");
  if (body.version !== 1) return invalid("Unknown description version.");
  if (body.slug !== slug)
    return invalid("The slug does not match the object name.");
  const price = body.price;
  const form = parseSceneInput(
    {
      slug,
      name: body.name,
      description: body.description,
      category: body.category,
      // The contract carries cents, the form takes euros.
      price: Number.isSafeInteger(price)
        ? formatEuroInput(price as number)
        : null,
      status: "DRAFT",
      featured: false,
    },
    "create",
  );
  if (!form.ok) return invalid(Object.values(form.errors)[0]);

  if (!Array.isArray(body.files) || !body.files.length)
    return invalid("No files listed.");
  if (body.files.length > maxImportFiles)
    return invalid(`More than ${maxImportFiles} files.`);
  const files: ImportFile[] = [];
  const names = new Set<string>();
  for (const entry of body.files) {
    const file = record(entry, ["name", "size"]);
    if (!file) return invalid("A file entry is malformed.");
    const { name, size } = file;
    if (!isValidFileKey(name) || !contentTypeForKey(name))
      return invalid("A file name is not a valid .mp4 or .png name.");
    if (!name.startsWith(`${slug}-`))
      return invalid(`File names must start with "${slug}-".`);
    if (names.has(name)) return invalid(`${name} is listed twice.`);
    if (
      !Number.isSafeInteger(size) ||
      (size as number) <= 0 ||
      (size as number) > maxUploadBytes
    )
      return invalid(`${name} has an unusable size.`);
    names.add(name);
    files.push({ name, size: size as number });
  }
  return { ok: true, scene: form.value, files };
}
