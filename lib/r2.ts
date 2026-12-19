import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { prisma } from "./db";
import { getProduct } from "./products";
import type { SignedLink } from "./types";

const lifetime = 7 * 24 * 60 * 60;
let client: S3Client | undefined;

async function signFiles(
  files: { file: string; expiresAt: Date }[],
): Promise<SignedLink[]> {
  if (!files.length) return [];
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
    throw new Error("Ein separater privater R2-Bucket muss konfiguriert sein.");
  }

  const s3 = (client ??= new S3Client({
    region: "auto",
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
  }));
  const distinct = new Map<string, { file: string; expiresAt: Date }>();
  for (const entry of files) {
    const current = distinct.get(entry.file);
    if (!current || current.expiresAt < entry.expiresAt)
      distinct.set(entry.file, entry);
  }
  return Promise.all(
    Array.from(distinct.values(), async (entry) => {
      const filename = entry.file.split("/").at(-1);
      const command = new GetObjectCommand({
        Bucket: R2_BUCKET_PRIVATE,
        Key: entry.file,
        ResponseContentDisposition: `attachment; filename="${filename}"`,
      });
      const url = await getSignedUrl(s3, command, {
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
    if (order.status !== "PAID")
      throw new Error("Die Bestellung wurde nicht bezahlt.");

    // Keep retries of the initial email identical, including the signed URLs.
    const first = initial
      ? await tx.downloadLink.findFirst({
          where: { orderItem: { orderId }, expiresAt: { gt: new Date() } },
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
    const entries = order.items.flatMap((item) => {
      const plan = getProduct(item.scene)?.packages.find(
        (entry) => entry.id === item.package,
      );
      if (!plan)
        throw new Error("Die Dateien für eine Bestellposition fehlen.");
      return [...plan.files]
        .sort()
        .map((file) => ({
          orderItemId: item.id,
          file: `${item.scene}/${file}`,
          expiresAt,
        }));
    });
    if (!entries.length)
      throw new Error("Die Bestellung enthält keine Dateien.");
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
      orderItem: { orderId, order: { status: "PAID" } },
      expiresAt: { gt: new Date() },
    },
    select: { file: true, expiresAt: true },
    orderBy: { file: "asc" },
  });
  return signFiles(links);
}
