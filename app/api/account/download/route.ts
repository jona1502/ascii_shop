import { after } from "next/server";
import { newestLink, consumeAccountDownload } from "@/lib/account-downloads";
import { accountQuotaKey, accountRefusal } from "@/lib/account-library";
import { getSession } from "@/lib/auth";
import { getProductsAnyStatus } from "@/lib/catalog";
import { isOpenCustomOrder } from "@/lib/custom-order";
import { isValidFileKey } from "@/lib/catalog-import";
import { prisma } from "@/lib/db";
import { recordDownload } from "@/lib/download-events";
import { presignDownload } from "@/lib/r2";

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

const refuse = (status: number, error: string) =>
  Response.json({ error }, { status, headers });

// One answer for everything a stranger could probe.
const notAvailable = () => refuse(404, "This download is not available.");

/**
 * A download from the account: no link and no expiry, but every request is
 * checked against the signed-in owner. A POST, so that nothing is counted by
 * prefetching, and only from the shop itself.
 */
export async function POST(request: Request) {
  const shopUrl = process.env.BETTER_AUTH_URL ?? request.url;
  const site = request.headers.get("sec-fetch-site");
  if (
    request.headers.get("origin") !== new URL(shopUrl).origin ||
    (site && site !== "same-origin")
  )
    return refuse(403, "Invalid origin.");
  try {
    const secret = process.env.BETTER_AUTH_SECRET;
    if (!secret) throw new Error("BETTER_AUTH_SECRET is missing.");
    const session = await getSession();
    if (!session?.user.emailVerified)
      return refuse(401, "Please sign in again.");

    const input: unknown = await request.json().catch(() => null);
    const { item: itemId, file: name } = (input ?? {}) as Record<
      string,
      unknown
    >;
    if (
      typeof itemId !== "string" ||
      typeof name !== "string" ||
      itemId.length > 64 ||
      name.length > 200
    )
      return notAvailable();

    const item = await prisma.orderItem.findFirst({
      where: { id: itemId, order: { userId: session.user.id } },
      select: {
        scene: true,
        package: true,
        links: newestLink,
        order: {
          select: {
            id: true,
            status: true,
            stripeSessionId: true,
            downloadsRevokedAt: true,
          },
        },
      },
    });
    if (!item || (await isOpenCustomOrder(item.order.id)))
      return notAvailable();
    const pack = (await getProductsAnyStatus([item.scene]))
      .get(item.scene)
      ?.packages.find((entry) => entry.id === item.package);
    if (!pack?.files.includes(name) || !isValidFileKey(name))
      return notAvailable();
    const file = `${item.scene}/${name}`;

    const record = (result: "redirected" | "forbidden" | "revoked" | "limit") =>
      after(() =>
        recordDownload({
          refusalKey: accountQuotaKey(itemId, file),
          orderId: item.order.id,
          file,
          result,
          headers: request.headers,
          secret,
        }),
      );

    const refusal = accountRefusal(
      item.order,
      Boolean(item.links[0]?.revokedAt),
    );
    if (refusal) {
      record(refusal);
      return notAvailable();
    }
    // Signed first: a broken storage setup must not use up a download.
    const url = await presignDownload(file);
    if (!(await consumeAccountDownload(itemId, file))) {
      record("limit");
      return refuse(
        429,
        "You have reached the download limit for this file. It resets within 30 days.",
      );
    }
    record("redirected");
    return Response.json({ url }, { headers });
  } catch (error) {
    console.error("[account download] failed", {
      error: error instanceof Error ? error.name : "Unknown error",
    });
    return refuse(503, "Downloads are not available right now. Please try again.");
  }
}
