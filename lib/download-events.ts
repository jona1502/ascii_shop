// Server only: the log of downloads, see lib/download-rules.ts.
import { prisma } from "./db";
import {
  eventIpHash,
  refusalEventId,
  type Refusal,
} from "./download-rules";
import { clientIpOptions } from "./security-rules";

/**
 * Records one use of a download link, a refusal only once an hour. The address
 * is only kept as a keyed hash. A record that cannot be written never fails
 * the download.
 */
export async function recordDownload({
  headers,
  secret,
  // What refusals are counted by, for a download without a link.
  refusalKey,
  ...event
}: {
  downloadLinkId?: string;
  refusalKey?: string;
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
      await tx.downloadEvent.createMany({
        data: {
          ...event,
          id: refusalEventId(
            event.downloadLinkId ?? refusalKey!,
            event.result,
            new Date(),
          ),
          ipHash: eventIpHash(ip ?? null, order.email, secret),
        },
        skipDuplicates: true,
      });
    }, {
      // As long as a single query waits for a connection. The default of
      // 2 seconds lost records in a burst, and nobody waits for this one.
      maxWait: 10_000,
    });
  } catch (error) {
    // Only the error type: messages of database errors can quote the data.
    console.error("[download] not recorded", {
      error: error instanceof Error ? error.name : "Unknown error",
    });
  }
}
