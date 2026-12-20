import { adminRoute } from "@/lib/admin-action";
import { resolveCustomer } from "@/lib/customer-target";
import { prisma } from "@/lib/db";

/** Signs the customer out everywhere. */
export const POST = adminRoute(async ({ request, admin, audit }) => {
  const user = await resolveCustomer(request, admin.id, "revoke");
  if (user instanceof Response) return user;

  const revoked = await prisma.$transaction(async (tx) => {
    const { count } = await tx.session.deleteMany({
      where: { userId: user.id },
    });
    await audit(
      {
        action: "customer.revoke_sessions",
        targetType: "user",
        targetId: user.id,
        after: { sessionsRevoked: count },
      },
      tx,
    );
    return count;
  });
  return { ok: true, sessionsRevoked: revoked };
});
