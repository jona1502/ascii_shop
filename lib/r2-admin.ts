import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  r2Settings,
  uploadUrlLifetime,
  type ObjectInfo,
  type R2Settings,
} from "./catalog-upload.ts";

// Admin access to the private bucket: list, read, check, upload and delete.
// Downloads for customers stay in lib/r2.ts.

const requestTimeout = 8000;
const uploadTimeout = 30_000;
let cached: { settings: R2Settings; s3: S3Client } | undefined;

function storage() {
  const settings = r2Settings(process.env);
  if (!settings) return null;
  if (
    cached?.settings.accountId === settings.accountId &&
    cached.settings.accessKeyId === settings.accessKeyId &&
    cached.settings.secretAccessKey === settings.secretAccessKey
  )
    return { ...cached, settings };
  const s3 = new S3Client({
    region: "auto",
    endpoint: `https://${settings.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: settings.accessKeyId,
      secretAccessKey: settings.secretAccessKey,
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
  cached = { settings, s3 };
  return cached;
}

/** False in local development without R2: the admin shows a notice instead. */
export function isStorageConfigured() {
  return r2Settings(process.env) !== null;
}

export type ObjectState =
  | ({ state: "present" } & ObjectInfo)
  | { state: "missing" }
  | { state: "error" }
  | { state: "not-configured" };

/** HeadObject on the private bucket. Never throws. */
export async function headObject(key: string): Promise<ObjectState> {
  const target = storage();
  if (!target) return { state: "not-configured" };
  try {
    const head = await target.s3.send(
      new HeadObjectCommand({ Bucket: target.settings.bucket, Key: key }),
      { abortSignal: AbortSignal.timeout(requestTimeout) },
    );
    return {
      state: "present",
      size: head.ContentLength,
      contentType: head.ContentType,
    };
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } })
      .$metadata?.httpStatusCode;
    if (status === 404 || (error as Error).name === "NotFound")
      return { state: "missing" };
    console.error("[admin] storage check failed", {
      key,
      error: error instanceof Error ? error.name : "Unknown error",
    });
    return { state: "error" };
  }
}

/**
 * URL for the browser to PUT one file to. The content type and the exact size
 * are part of the signature, so the storage rejects any other upload.
 * Null when R2 is not configured.
 */
export async function presignUpload(
  key: string,
  contentType: string,
  size: number,
) {
  const target = storage();
  if (!target) return null;
  return getSignedUrl(
    target.s3,
    new PutObjectCommand({
      Bucket: target.settings.bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: size,
    }),
    {
      expiresIn: uploadUrlLifetime,
      signableHeaders: new Set(["content-type", "content-length"]),
    },
  );
}

/** Stores an object the server built itself; false on failure. */
export async function putObject(
  key: string,
  data: Uint8Array,
  contentType: string,
) {
  const target = storage();
  if (!target) return false;
  try {
    await target.s3.send(
      new PutObjectCommand({
        Bucket: target.settings.bucket,
        Key: key,
        Body: data,
        ContentType: contentType,
      }),
      { abortSignal: AbortSignal.timeout(uploadTimeout) },
    );
    return true;
  } catch (error) {
    console.error("[admin] storage write failed", {
      key,
      error: error instanceof Error ? error.name : "Unknown error",
    });
    return false;
  }
}

/**
 * An object or a range of it as a stream. Null if it cannot be read. `signal`
 * is the one of the visitor's request, so that a closed page ends the read.
 */
export async function getObject(
  key: string,
  range: string | undefined,
  signal: AbortSignal,
) {
  const target = storage();
  if (!target) return null;
  try {
    const object = await target.s3.send(
      new GetObjectCommand({
        Bucket: target.settings.bucket,
        Key: key,
        Range: range,
      }),
      { abortSignal: signal },
    );
    if (!object.Body) return null;
    return {
      body: object.Body.transformToWebStream() as ReadableStream,
      length: object.ContentLength,
      contentRange: object.ContentRange,
    };
  } catch (error) {
    console.error("[admin] storage read failed", {
      key,
      error: error instanceof Error ? error.name : "Unknown error",
    });
    return null;
  }
}

/** Deletes an object; false when R2 is missing or the call failed. */
export async function deleteObject(key: string) {
  const target = storage();
  if (!target) return false;
  try {
    await target.s3.send(
      new DeleteObjectCommand({ Bucket: target.settings.bucket, Key: key }),
      { abortSignal: AbortSignal.timeout(requestTimeout) },
    );
    return true;
  } catch (error) {
    console.error("[admin] storage delete failed", {
      key,
      error: error instanceof Error ? error.name : "Unknown error",
    });
    return false;
  }
}

/**
 * One page of the keys below a prefix. Never throws; null when the storage is
 * not configured or the call failed.
 */
export async function listKeys(prefix: string, signal: AbortSignal) {
  const target = storage();
  if (!target) return null;
  try {
    const page = await target.s3.send(
      new ListObjectsV2Command({
        Bucket: target.settings.bucket,
        Prefix: prefix,
        MaxKeys: 1000,
      }),
      { abortSignal: signal },
    );
    return {
      keys: (page.Contents ?? []).flatMap(({ Key }) => (Key ? [Key] : [])),
      truncated: page.IsTruncated === true,
    };
  } catch (error) {
    console.error("[admin] storage listing failed", {
      prefix,
      error: error instanceof Error ? error.name : "Unknown error",
    });
    return null;
  }
}

/** A small text object, never read beyond `maxBytes`. Never throws. */
export async function readText(
  key: string,
  maxBytes: number,
  signal: AbortSignal,
): Promise<
  | { state: "present"; text: string }
  | { state: "missing" | "too-large" | "error" }
> {
  const target = storage();
  if (!target) return { state: "error" };
  try {
    const object = await target.s3.send(
      new GetObjectCommand({ Bucket: target.settings.bucket, Key: key }),
      { abortSignal: signal },
    );
    const body = object.Body as
      | (NodeJS.ReadableStream & {
          destroy(error?: Error): void;
          transformToString(): Promise<string>;
        })
      | undefined;
    if (!body) return { state: "error" };
    if (!(object.ContentLength! <= maxBytes)) {
      body.destroy();
      return { state: "too-large" };
    }
    // The signal ends the request, not a body that stalls after the headers.
    const stop = () => body.destroy(new Error("Timed out."));
    signal.addEventListener("abort", stop);
    try {
      return { state: "present", text: await body.transformToString() };
    } finally {
      signal.removeEventListener("abort", stop);
    }
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } })
      .$metadata?.httpStatusCode;
    if (status === 404) return { state: "missing" };
    console.error("[admin] storage read failed", {
      key,
      error: error instanceof Error ? error.name : "Unknown error",
    });
    return { state: "error" };
  }
}
