import { adminRoute } from "@/lib/admin-action";
import { parseBanReason } from "@/lib/customer-rules";
import { customerError, resolveCustomer } from "@/lib/customer-target";
import { prisma } from "@/lib/db";

/** Bans the account and ends all its sessions. Body: { reason?: string }. */
export const POST = adminRoute(async ({ request, admin, body, audit }) => {
  const user = await resolveCustomer(request, admin.id, "ban");
  if (user instanceof Response) return user;
  const reason = parseBanReason(body.reason);
  if (!reason.ok) return customerError("The reason is invalid.", 400);

  const revoked = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { banned: true, banReason: reason.value, banExpires: null },
    });
    const { count } = await tx.session.deleteMany({
      where: { userId: user.id },
    });
    await audit(
      {
        action: "customer.ban",
        targetType: "user",
        targetId: user.id,
        before: { banned: user.banned, banReason: user.banReason },
        after: { banned: true, banReason: reason.value, sessionsRevoked: count },
      },
      tx,
    );
    return count;
  });
  return { ok: true, sessionsRevoked: revoked };
});
