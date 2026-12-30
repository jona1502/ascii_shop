import { createHash } from "node:crypto";
import { after } from "next/server";
import { isOpenCustomOrder } from "@/lib/custom-order";
import { prisma } from "@/lib/db";
import { sendOrderMail } from "@/lib/email";
import { sameEmail } from "@/lib/email-match";
import { resendCustomOrderMail } from "@/lib/order-delivery";
import { downloadableWhere } from "@/lib/order-status";

const windowSeconds = 15 * 60;

export async function POST(request: Request) {
  const shopUrl = process.env.BETTER_AUTH_URL ?? request.url;
  if (request.headers.get("origin") !== new URL(shopUrl).origin) {
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  }
  const input: unknown = await request.json().catch(() => null);
  if (
    !input ||
    typeof input !== "object" ||
    !("orderId" in input) ||
    !("email" in input) ||
    typeof input.orderId !== "string" ||
    typeof input.email !== "string"
  ) {
    return Response.json(
      { error: "Enter an order number and email address." },
      { status: 400 },
    );
  }

  const orderId = input.orderId.trim();
  const email = input.email.trim().toLowerCase();
  if (
    !/^[a-z0-9]{20,40}$/i.test(orderId) ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return Response.json(
      { error: "Check the order number and email address." },
      { status: 400 },
    );
  }

  const key =
    "resend:" +
    createHash("sha256")
      .update(orderId + "\n" + email)
      .digest("hex");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + windowSeconds * 1000);
  const allowed = await prisma.$transaction(async (tx) => {
    async function consume(bucket: string, limit: number) {
      const [row] = await tx.$queryRaw<{ count: number }[]>`
        INSERT INTO "RateLimit" ("key", "count", "expiresAt")
        VALUES (${bucket}, 1, ${expiresAt})
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE WHEN "RateLimit"."expiresAt" <= ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
          "expiresAt" = CASE WHEN "RateLimit"."expiresAt" <= ${now} THEN ${expiresAt} ELSE "RateLimit"."expiresAt" END
        WHERE "RateLimit"."expiresAt" <= ${now} OR "RateLimit"."count" < ${limit}
        RETURNING "count"`;
      return row?.count ?? 0;
    }

    const globalCount = await consume("resend:global", 120);
    if (!globalCount) return false;
    if (globalCount === 1) {
      await tx.rateLimit.deleteMany({
        where: { key: { startsWith: "resend:" }, expiresAt: { lte: now } },
      });
    }
    return Boolean(await consume(key, 3));
  });
  if (!allowed) {
    return Response.json(
      { error: "Please wait before trying again." },
      {
        status: 429,
        headers: { "Retry-After": String(windowSeconds) },
      },
    );
  }

  // A uniform reply keeps the existence of paid orders private.
  after(async () => {
    try {
      const order = await prisma.order.findFirst({
        where: {
          id: orderId,
          email: sameEmail(email),
          ...downloadableWhere(),
        },
        select: { id: true },
      });
      if (!order) return;
      // Nothing to link yet: the confirmation of the custom order instead.
      if (await isOpenCustomOrder(order.id))
        await resendCustomOrderMail(order.id);
      else await sendOrderMail(order.id, true);
    } catch (error) {
      console.error(
        "Resending download links failed",
        error instanceof Error ? error.message : "Unknown error",
      );
    }
  });
  return Response.json({ ok: true }, { status: 202 });
}
