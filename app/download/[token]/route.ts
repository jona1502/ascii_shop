import { after } from "next/server";
import { prisma } from "@/lib/db";
import { recordDownload } from "@/lib/download-events";
import {
  isSpeculative,
  linkIdFromToken,
  maxDownloadsPerLink,
  refusalOf,
} from "@/lib/download-rules";
import { presignDownload } from "@/lib/r2";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

const redirect = (location: string) =>
  new Response(null, {
    status: 302,
    headers: { ...headers, Location: location },
  });

/** One page for every refusal, which only names an expiry. */
const unavailable = (expired = false) =>
  redirect(`/download/unavailable${expired ? "?reason=expired" : ""}`);

// Not the page above: the address stays, so a reload tries again. It needs no
// database, unlike every page of the shop.
const tryLater = () =>
  new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      "<title>Download not available right now</title>" +
      '<body style="font:16px/1.5 system-ui,sans-serif;color:#111;max-width:32rem;margin:4rem auto;padding:0 1rem">' +
      "<h1>Download not available right now</h1>" +
      "<p>Your link was not used. Please reload this page in a few minutes.</p>",
    {
      status: 503,
      headers: {
        ...headers,
        "Content-Type": "text/html; charset=utf-8",
        "Retry-After": "300",
      },
    },
  );

/**
 * Mail scanners and chat previews probe links with HEAD. Without this handler
 * Next.js would answer it by running GET, which counts as a download.
 */
export function HEAD() {
  return new Response(null, { headers });
}

/** Checks the link and sends the browser on to the storage, never the file. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  // A refused prefetch is requested again when the link is really opened.
  if (isSpeculative(request.headers))
    return new Response(null, { status: 503, headers });
  try {
    const secret = process.env.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("BETTER_AUTH_SECRET is missing.");
    const linkId = linkIdFromToken((await params).token, secret);
    if (!linkId) return unavailable();
    const link = await prisma.downloadLink.findUnique({
      where: { id: linkId },
      select: {
        file: true,
        expiresAt: true,
        revokedAt: true,
        useCount: true,
        orderItem: {
          select: {
            order: {
              select: { id: true, status: true, stripeSessionId: true },
            },
          },
        },
      },
    });
    if (!link) return unavailable();
    const { order } = link.orderItem;

    let refusal = refusalOf(link, order, new Date());
    let location = "";
    if (!refusal) {
      location = await presignDownload(link.file);
      // One statement, so parallel requests cannot pass the limit.
      const { count } = await prisma.downloadLink.updateMany({
        where: {
          id: linkId,
          revokedAt: null,
          useCount: { lt: maxDownloadsPerLink },
        },
        data: { useCount: { increment: 1 } },
      });
      if (!count) refusal = "limit";
    }

    const result = refusal ?? "redirected";
    after(() =>
      recordDownload({
        downloadLinkId: linkId,
        orderId: order.id,
        file: link.file,
        result,
        headers: request.headers,
        secret,
      }),
    );
    return refusal ? unavailable(refusal === "expired") : redirect(location);
  } catch (error) {
    console.error("[download] failed", {
      error: error instanceof Error ? error.name : "Unknown error",
    });
    return tryLater();
  }
}
