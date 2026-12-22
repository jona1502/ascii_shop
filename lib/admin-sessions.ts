// The signed-in admin's own sessions. Every query is bound to their user id,
// and none of them selects the token.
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

/** False if the admin has no such session, whoever else may have it. */
export function endAdminSession(admin: Admin, id: string, audit: Audit) {
  return prisma.$transaction(async (tx) => {
    const where = { id, userId: admin.id };
    const session = await tx.session.findFirst({
      where,
      select: { createdAt: true, userAgent: true },
    });
    if (!session) return false;
    const { count } = await tx.session.deleteMany({ where });
    if (!count) return false;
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
    return true;
  });
}

export function endOtherAdminSessions(
  admin: Admin,
  currentId: string,
  audit: Audit,
) {
  return prisma.$transaction(async (tx) => {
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
