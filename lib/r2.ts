import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { prisma } from "./db";
import { getProductsAnyStatus } from "./catalog";
import { isValidFileKey } from "./catalog-import";
import { storageUrlSeconds } from "./download-rules";
import { canDownload, downloadableWhere } from "./order-status";
import type { SignedLink } from "./types";

const lifetime = 7 * 24 * 60 * 60;
/** How long Resend remembers an idempotency key, in milliseconds. */
const retryWindow = 24 * 60 * 60 * 1000;
let client: S3Client | undefined;

/** The private bucket, or an error if it is not configured. */
function storage() {
  const {
    R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY,
    R2_BUCKET_PRIVATE,
    R2_BUCKET_PUBLIC,
  } = process.env;
  if (
    !R2_ACCOUNT_ID ||
    !R2_ACCESS_KEY_ID ||
    !R2_SECRET_ACCESS_KEY ||
    !R2_BUCKET_PRIVATE ||
    R2_BUCKET_PRIVATE === R2_BUCKET_PUBLIC
  ) {
    throw new Error("A separate private R2 bucket must be configured.");
  }

  client ??= new S3Client({
    region: "auto",
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
  return { s3: client, bucket: R2_BUCKET_PRIVATE };
}

function fileCommand(bucket: string, file: string) {
  const filename = file.split("/").at(-1);
  return new GetObjectCommand({
    Bucket: bucket,
    Key: file,
    ResponseContentDisposition: `attachment; filename="${filename}"`,
  });
}

/** The short-lived storage address the download route redirects to. */
export async function presignDownload(file: string) {
  const { s3, bucket } = storage();
  return getSignedUrl(s3, fileCommand(bucket, file), {
    expiresIn: storageUrlSeconds,
  });
}

async function signFiles(
  files: { file: string; expiresAt: Date }[],
): Promise<SignedLink[]> {
  if (!files.length) return [];
  const { s3, bucket } = storage();
  const distinct = new Map<string, { file: string; expiresAt: Date }>();
  for (const entry of files) {
    const current = distinct.get(entry.file);
    if (!current || current.expiresAt < entry.expiresAt)
      distinct.set(entry.file, entry);
  }
  return Promise.all(
    Array.from(distinct.values(), async (entry) => {
      const url = await getSignedUrl(s3, fileCommand(bucket, entry.file), {
        signingDate: new Date(entry.expiresAt.getTime() - lifetime * 1000),
        expiresIn: lifetime,
      });
      return { ...entry, url };
    }),
  );
}

export async function createSignedLinks(
  orderId: string,
  initial = false,
): Promise<SignedLink[]> {
  const links = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"download-links:" + orderId}, 0))`;
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: { orderBy: { id: "asc" } } },
    });
    if (!canDownload(order))
      throw new Error("The order has no download access.");

    // Keep retries of the initial email identical, including the signed URLs.
    // Later sends get new links, or they could arrive almost expired.
    const first = initial
      ? await tx.downloadLink.findFirst({
          where: {
            orderItem: { orderId },
            createdAt: { gt: new Date(Date.now() - retryWindow) },
            expiresAt: { gt: new Date() },
          },
          orderBy: { expiresAt: "asc" },
          select: { expiresAt: true },
        })
      : null;
    if (first) {
      return tx.downloadLink.findMany({
        where: { orderItem: { orderId }, expiresAt: first.expiresAt },
        orderBy: [{ orderItemId: "asc" }, { file: "asc" }],
        select: { file: true, expiresAt: true },
      });
    }

    const expiresAt = new Date(
      (Math.floor(Date.now() / 1000) + lifetime) * 1000,
    );
    // A paid order keeps its downloads when the scene is archived later.
    const products = await getProductsAnyStatus(
      order.items.map((item) => item.scene),
      tx,
    );
    const entries = order.items.flatMap((item) => {
      const plan = products
        .get(item.scene)
        ?.packages.find((entry) => entry.id === item.package);
      if (!plan?.files.length)
        throw new Error("Files for an order item are missing.");
      for (const file of plan.files)
        if (!isValidFileKey(file))
          throw new Error(
            `Invalid file key for ${item.scene}: ${JSON.stringify(file)}`,
          );
      return [...plan.files]
        .sort()
        .map((file) => ({
          orderItemId: item.id,
          file: `${item.scene}/${file}`,
          expiresAt,
        }));
    });
    if (!entries.length)
      throw new Error("The order contains no files.");
    await tx.downloadLink.createMany({ data: entries });
    return entries.map(({ file, expiresAt }) => ({ file, expiresAt }));
  });
  return signFiles(links);
}

export async function getActiveSignedLinks(
  orderId: string,
): Promise<SignedLink[]> {
  const links = await prisma.downloadLink.findMany({
    where: {
      orderItem: { orderId, order: downloadableWhere() },
      expiresAt: { gt: new Date() },
    },
    select: { file: true, expiresAt: true },
    orderBy: { file: "asc" },
  });
  return signFiles(links);
}
