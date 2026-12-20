import {
  DeleteObjectCommand,
  HeadObjectCommand,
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

// Admin access to the private bucket: check, upload and delete scene files.
// Downloads for customers stay in lib/r2.ts.

const requestTimeout = 8000;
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
