// Server only: the log of downloads, see lib/download-rules.ts.
import { prisma } from "./db";
import { eventIpHash, type Refusal } from "./download-rules";
import { clientIpOptions } from "./security-rules";

/**
 * Records one use of a download link. The address is only kept as a keyed
 * hash. A record that cannot be written never fails the download.
 */
export async function recordDownload({
  headers,
  secret,
  ...event
}: {
  downloadLinkId: string;
  orderId: string;
  file: string;
  result: "redirected" | Refusal;
  headers: Headers;
  secret: string;
}) {
  try {
    const ip = clientIpOptions.ipAddressHeaders
      .map((name) => headers.get(name)?.trim())
      .find(Boolean);
    await prisma.$transaction(async (tx) => {
      // Waits for a running anonymization and makes a later one wait, so
      // that neither order of the two leaves a hash behind.
      const [order] = await tx.$queryRaw<{ email: string }[]>`
        SELECT "email" FROM "Order" WHERE "id" = ${event.orderId} FOR SHARE`;
      if (!order) return;
      await tx.downloadEvent.create({
        data: { ...event, ipHash: eventIpHash(ip ?? null, order.email, secret) },
      });
    });
  } catch (error) {
    // Only the error type: messages of database errors can quote the data.
    console.error("[download] not recorded", {
      error: error instanceof Error ? error.name : "Unknown error",
    });
  }
}
