// The signed-in admin's own sessions. Every query is bound to their user id,
// and none of them selects the token.
import type { Prisma } from "@prisma/client";
import type { AdminContext } from "@/lib/admin-action";
import { browserName } from "@/lib/admin-session-rules";
import { prisma } from "@/lib/db";

type Admin = AdminContext["admin"];
type Audit = AdminContext["audit"];

export function listAdminSessions(userId: string) {
  return prisma.session.findMany({
    where: { userId, expiresAt: { gt: new Date() } },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      createdAt: true,
      updatedAt: true,
      expiresAt: true,
      ipAddress: true,
      userAgent: true,
    },
  });
}

/**
 * Locks all sessions of the admin, always in the same order, and says whether
 * the one asking is still among them. Without this, two sessions that end each
 * other at the same moment both succeed and nobody stays signed in.
 */
async function lockSessions(
  tx: Prisma.TransactionClient,
  userId: string,
  currentId: string,
) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Session" WHERE "userId" = ${userId}
    ORDER BY "id" FOR UPDATE`;
  return rows.some((row) => row.id === currentId);
}

/**
 * "missing" if the admin has no such session, whoever else may have it.
 * "signedout" if the current session was ended in the meantime.
 */
export function endAdminSession(
  admin: Admin,
  currentId: string,
  id: string,
  audit: Audit,
) {
  return prisma.$transaction(async (tx) => {
    if (!(await lockSessions(tx, admin.id, currentId))) return "signedout";
    const where = { id, userId: admin.id };
    const session = await tx.session.findFirst({
      where,
      select: { createdAt: true, userAgent: true },
    });
    if (!session) return "missing";
    await tx.session.deleteMany({ where });
    await audit(
      {
        action: "admin.end_session",
        targetType: "user",
        targetId: admin.id,
        before: {
          browser: browserName(session.userAgent),
          startedAt: session.createdAt.toISOString(),
        },
      },
      tx,
    );
    return "ended";
  });
}

/** How many live sessions were ended, or null if the current one is gone. */
export function endOtherAdminSessions(
  admin: Admin,
  currentId: string,
  audit: Audit,
) {
  return prisma.$transaction(async (tx) => {
    if (!(await lockSessions(tx, admin.id, currentId))) return null;
    const others = { userId: admin.id, id: { not: currentId } };
    // Expired rows signed nobody in, so they are removed without being counted.
    await tx.session.deleteMany({
      where: { ...others, expiresAt: { lte: new Date() } },
    });
    const { count } = await tx.session.deleteMany({ where: others });
    await audit(
      {
        action: "admin.end_other_sessions",
        targetType: "user",
        targetId: admin.id,
        after: { sessionsRevoked: count },
      },
      tx,
    );
    return count;
  });
}
