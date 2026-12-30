import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { Prisma } from "@prisma/client";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { prisma } from "./db";
import { getProductsAnyStatus } from "./catalog";
import { isOpenCustomOrder } from "./custom-order";
import { isValidFileKey } from "./catalog-import";
import {
  downloadUrl,
  maxDownloadsPerLink,
  storageUrlSeconds,
} from "./download-rules";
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

/** Throws if downloads cannot work, so a page can say so before a click. */
export function assertStorage() {
  storage();
}

/** The short-lived storage address the download route redirects to. */
export async function presignDownload(file: string) {
  const { s3, bucket } = storage();
  return getSignedUrl(s3, fileCommand(bucket, file), {
    expiresIn: storageUrlSeconds,
  });
}

type LinkRow = { id: string; file: string; expiresAt: Date };

const linkFields = { id: true, file: true, expiresAt: true } as const;
// Older rows first, so the same query always picks the same link per file.
const ageOrder = [{ createdAt: "asc" }, { id: "asc" }] as const;

/** The addresses of the shop's download route, one per file. */
function shopLinks(rows: LinkRow[]): SignedLink[] {
  if (!rows.length) return [];
  const { BETTER_AUTH_URL: shopUrl, BETTER_AUTH_SECRET: secret } = process.env;
  if (!shopUrl || !secret)
    throw new Error("BETTER_AUTH_URL and BETTER_AUTH_SECRET are required.");
  // A broken storage setup has to fail here, not at the customer's click.
  storage();
  const distinct = new Map<string, LinkRow>();
  for (const row of rows) {
    const current = distinct.get(row.file);
    if (!current || current.expiresAt < row.expiresAt)
      distinct.set(row.file, row);
  }
  return Array.from(distinct.values(), ({ id, file, expiresAt }) => ({
    file,
    expiresAt,
    url: downloadUrl(shopUrl, id, secret),
  }));
}

/** Held while the links of an order are created or revoked. */
export async function lockDownloadLinks(
  tx: Prisma.TransactionClient,
  orderId: string,
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"download-links:" + orderId}, 0))`;
}

/** Ends every link of the order that could still work. Returns how many. */
export async function revokeDownloadLinks(
  tx: Prisma.TransactionClient,
  orderId: string,
) {
  await lockDownloadLinks(tx, orderId);
  const now = new Date();
  // Also without a link left to revoke: the account downloads need none.
  await tx.order.update({
    where: { id: orderId },
    data: { downloadsRevokedAt: now },
  });
  const { count } = await tx.downloadLink.updateMany({
    where: {
      orderItem: { orderId },
      revokedAt: null,
      expiresAt: { gt: now },
    },
    data: { revokedAt: now },
  });
  return count;
}

export async function createSignedLinks(
  orderId: string,
  initial = false,
): Promise<SignedLink[]> {
  const links = await prisma.$transaction(async (tx) => {
    await lockDownloadLinks(tx, orderId);
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: { orderBy: { id: "asc" } } },
    });
    if (!canDownload(order))
      throw new Error("The order has no download access.");
    if (await isOpenCustomOrder(orderId, tx))
      throw new Error("The custom order is not delivered yet.");

    const batch = (expiresAt: Date) =>
      tx.downloadLink.findMany({
        where: { orderItem: { orderId }, expiresAt, revokedAt: null },
        orderBy: [{ orderItemId: "asc" }, { file: "asc" }, ...ageOrder],
        select: linkFields,
      });

    // Keep retries of the initial email identical, including the signed URLs.
    // Later sends get new links, or they could arrive almost expired.
    const first = initial
      ? await tx.downloadLink.findFirst({
          where: {
            orderItem: { orderId },
            createdAt: { gt: new Date(Date.now() - retryWindow) },
            expiresAt: { gt: new Date() },
            revokedAt: null,
          },
          orderBy: { expiresAt: "asc" },
          select: { expiresAt: true },
        })
      : null;
    if (first) return batch(first.expiresAt);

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
    // New links end a revocation, for the account too.
    await tx.order.update({
      where: { id: orderId },
      data: { downloadsRevokedAt: null },
    });
    return batch(expiresAt);
  });
  return shopLinks(links);
}

export async function getActiveSignedLinks(
  orderId: string,
): Promise<SignedLink[]> {
  const links = await prisma.downloadLink.findMany({
    where: {
      orderItem: { orderId, order: downloadableWhere() },
      expiresAt: { gt: new Date() },
      revokedAt: null,
      useCount: { lt: maxDownloadsPerLink },
    },
    select: linkFields,
    orderBy: [{ file: "asc" }, ...ageOrder],
  });
  return shopLinks(links);
}
