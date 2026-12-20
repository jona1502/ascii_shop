// Pure rules for uploading scene files from the admin straight to the
// private bucket. No `@/` imports, so the tests load this file directly;
// that is why the relative imports carry the .ts extension.
import { slugError } from "./catalog-admin.ts";
import { isValidFileKey } from "./catalog-import.ts";

export const maxUploadBytes = 500 * 1024 * 1024;
/** Seconds a presigned upload URL stays valid. */
export const uploadUrlLifetime = 15 * 60;

export const allowedContentTypes = ["video/mp4", "image/png"] as const;
export type UploadContentType = (typeof allowedContentTypes)[number];

/** The only content type a file name may carry, or null. */
export function contentTypeForKey(key: string): UploadContentType | null {
  const match = /^.+\.(mp4|png)$/i.exec(key);
  if (!match) return null;
  return match[1].toLowerCase() === "mp4" ? "video/mp4" : "image/png";
}

export type UploadRequest = {
  slug: string;
  key: string;
  contentType: UploadContentType;
  size: number;
};

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

function parseTarget(
  body: Record<string, unknown>,
): Parsed<{ slug: string; key: string }> {
  if (slugError(body.slug) !== null) return { ok: false, error: "Invalid scene." };
  if (typeof body.key !== "string" || !isValidFileKey(body.key))
    return {
      ok: false,
      error:
        "Invalid file name. Use letters, digits, dot, underscore and hyphen only.",
    };
  return { ok: true, value: { slug: body.slug as string, key: body.key } };
}

/** Validates a request for an upload URL. Size is in bytes. */
export function parseUploadRequest(
  body: Record<string, unknown>,
): Parsed<UploadRequest> {
  const target = parseTarget(body);
  if (!target.ok) return target;
  const expected = contentTypeForKey(target.value.key);
  if (!expected)
    return { ok: false, error: "Only .mp4 and .png files can be uploaded." };
  if (body.contentType !== expected)
    return {
      ok: false,
      error: `The file type must be ${expected} for this file name.`,
    };
  const size = body.size;
  if (typeof size !== "number" || !Number.isInteger(size) || size <= 0)
    return { ok: false, error: "The file is empty." };
  if (size > maxUploadBytes)
    return {
      ok: false,
      error: `The file is too large (limit ${maxUploadBytes / 1024 / 1024} MB).`,
    };
  return { ok: true, value: { ...target.value, contentType: expected, size } };
}

/** Validates the confirmation sent after the browser finished the upload. */
export function parseConfirmRequest(body: Record<string, unknown>) {
  return parseTarget(body);
}

/** Key in the private bucket: `<slug>/<file>`. Throws for unsafe parts. */
export function objectKey(slug: string, key: string) {
  if (slugError(slug) !== null || !isValidFileKey(key))
    throw new Error("Invalid object key.");
  return `${slug}/${key}`;
}

/** What HeadObject reported for an uploaded object. */
export type ObjectInfo = { size?: number; contentType?: string };

/**
 * Checks the stored object against the rules, because the browser could have
 * uploaded something else than it announced. A message, or null if fine.
 */
export function checkUploadedObject(
  key: string,
  info: ObjectInfo,
): string | null {
  if (!info.size) return "The uploaded file is empty.";
  if (info.size > maxUploadBytes) return "The uploaded file is too large.";
  const type = info.contentType?.split(";")[0].trim().toLowerCase();
  if (type !== contentTypeForKey(key))
    return "The uploaded file has the wrong content type.";
  return null;
}

export type ConfirmOutcome =
  | { ok: true }
  | { ok: false; status: 409 | 422 | 502; message: string };

/**
 * Decides what a confirmation does with what HeadObject reported. Never
 * deletes anything: an object that fails the checks is reported (422) and the
 * admin removes it explicitly.
 */
export function confirmOutcome(
  key: string,
  head: { state: string } & ObjectInfo,
): ConfirmOutcome {
  if (head.state === "missing")
    return {
      ok: false,
      status: 409,
      message: "The file was not found in storage. Upload it again.",
    };
  if (head.state !== "present")
    return {
      ok: false,
      status: 502,
      message: "Storage could not be checked. Try again.",
    };
  const problem = checkUploadedObject(key, head);
  if (problem)
    return {
      ok: false,
      status: 422,
      message: `${problem} The scene was not changed. The object is still in storage: upload a correct file with the same name, or delete the object there.`,
    };
  return { ok: true };
}

export type R2Settings = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
};

/**
 * Private-bucket settings from the environment, or null when R2 is not
 * configured (local development without R2). The private bucket must exist
 * and differ from the public one, like in lib/r2.ts.
 */
export function r2Settings(
  env: Readonly<Record<string, string | undefined>>,
): R2Settings | null {
  const accountId = env.R2_ACCOUNT_ID;
  const accessKeyId = env.R2_ACCESS_KEY_ID;
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY;
  const bucket = env.R2_BUCKET_PRIVATE;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  if (bucket === env.R2_BUCKET_PUBLIC) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket };
}
