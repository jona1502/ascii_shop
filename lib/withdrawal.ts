// Server only: stores withdrawal declarations and sends their confirmation.
// Nothing here refunds anything.
import { createHmac } from "node:crypto";
import { prisma } from "./db";
import { sendWithdrawalMail } from "./email";
import { notifyOperator } from "./notify";
import { networkOf } from "./page-view-rules";
import {
  limitPrefix,
  matchState,
  orderKey,
  storeLimits,
  strangerMailLimits,
  type Declaration,
} from "./withdrawal-rules";

/** Addresses and order numbers do not appear in the RateLimit table. */
function bucket(kind: string, value = "") {
  const hash = value
    ? ":" +
      createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "")
        .update(value)
        .digest("hex")
    : "";
  return `${limitPrefix}${kind}${hash}`;
}

/** Counts one use; false once the limit of the window is reached. */
async function consume(
  key: string,
  { limit, windowMs }: { limit: number; windowMs: number },
) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + windowMs);
  const rows = await prisma.$queryRaw<unknown[]>`
    INSERT INTO "RateLimit" ("key", "count", "expiresAt")
    VALUES (${key}, 1, ${expiresAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."expiresAt" <= ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "expiresAt" = CASE WHEN "RateLimit"."expiresAt" <= ${now} THEN ${expiresAt} ELSE "RateLimit"."expiresAt" END
    WHERE "RateLimit"."expiresAt" <= ${now} OR "RateLimit"."count" < ${limit}
    RETURNING "count"`;
  return rows.length > 0;
}

/**
 * Stores a checked declaration, or returns null when a limit is reached. It
 * never reads orders: the answer is the same whether the order exists or not.
 */
export async function storeDeclaration(
  declaration: Declaration,
  ip: string | null,
) {
  const key = orderKey(declaration.orderNumber);
  // In this order: one busy network must not use up the shared limit.
  const allowed =
    (await consume(
      bucket("network", ip ? networkOf(ip) : "unknown"),
      storeLimits.network,
    )) &&
    (await consume(bucket("order", key), storeLimits.order)) &&
    (await consume(bucket("total"), storeLimits.total));
  if (!allowed) return null;
  return prisma.withdrawal.create({
    data: { ...declaration, orderKey: key },
  });
}

type Stored = NonNullable<Awaited<ReturnType<typeof storeDeclaration>>>;

export function orderOf({ orderKey }: { orderKey: string }) {
  return prisma.order.findUnique({
    where: { id: orderKey },
    select: { id: true, email: true },
  });
}

/** Sends the confirmation and marks the declaration. Throws if it fails. */
export async function sendConfirmation(withdrawal: Stored) {
  const order = await orderOf(withdrawal);
  await sendWithdrawalMail(
    withdrawal,
    matchState(withdrawal.email, order) === "match" ? order?.id : undefined,
  );
  await prisma.withdrawal.update({
    where: { id: withdrawal.id },
    data: { confirmationSentAt: new Date() },
  });
}

/** Everything that happens after the sender has their answer. */
export async function followUpDeclaration(withdrawal: Stored) {
  const order = await orderOf(withdrawal);
  notifyOperator("withdrawal", {
    withdrawalId: withdrawal.id,
    orderId: order?.id,
  });
  await prisma.rateLimit.deleteMany({
    where: {
      key: { startsWith: limitPrefix },
      expiresAt: { lte: new Date() },
    },
  });
  const allowed =
    matchState(withdrawal.email, order) === "match" ||
    ((await consume(
      bucket("recipient", withdrawal.email.toLowerCase()),
      strangerMailLimits.recipient,
    )) &&
      (await consume(bucket("strangers"), strangerMailLimits.total)));
  if (allowed) {
    try {
      await sendConfirmation(withdrawal);
      return;
    } catch {
      // In the mail log already; the admin can send it again.
    }
  }
  notifyOperator("withdrawal-mail", { withdrawalId: withdrawal.id });
}
