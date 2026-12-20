import { adminRoute } from "@/lib/admin-action";
import { customerError, resolveCustomer } from "@/lib/customer-target";
import { prisma } from "@/lib/db";

export const POST = adminRoute(async ({ request, admin, audit }) => {
  const user = await resolveCustomer(request, admin.id, "unban");
  if (user instanceof Response) return user;
  if (!user.banned) return customerError("The account is not banned.", 409);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { banned: false, banReason: null, banExpires: null },
    });
    await audit(
      {
        action: "customer.unban",
        targetType: "user",
        targetId: user.id,
        before: { banned: true, banReason: user.banReason },
        after: { banned: false },
      },
      tx,
    );
  });
  return { ok: true };
});
