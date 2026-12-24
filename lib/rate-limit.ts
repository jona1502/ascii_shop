// Server only: counters in the RateLimit table.
import { createHmac } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";

/** A key part that keeps an address or number out of the table. */
export const hashedPart = (value: string) =>
  createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "")
    .update(value)
    .digest("hex");

/** Counts one use; false once the limit of the window is reached. */
export async function consume(
  key: string,
  { limit, windowMs }: { limit: number; windowMs: number },
  db: Prisma.TransactionClient = prisma,
) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + windowMs);
  const rows = await db.$queryRaw<unknown[]>`
    INSERT INTO "RateLimit" ("key", "count", "expiresAt")
    VALUES (${key}, 1, ${expiresAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."expiresAt" <= ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "expiresAt" = CASE WHEN "RateLimit"."expiresAt" <= ${now} THEN ${expiresAt} ELSE "RateLimit"."expiresAt" END
    WHERE "RateLimit"."expiresAt" <= ${now} OR "RateLimit"."count" < ${limit}
    RETURNING "count"`;
  return rows.length > 0;
}
