import { adminRoute } from "@/lib/admin-action";
import { customerError, resolveCustomer } from "@/lib/customer-target";
import { prisma } from "@/lib/db";

/** Marks the email as verified without the customer clicking the link. */
export const POST = adminRoute(async ({ request, admin, audit }) => {
  const user = await resolveCustomer(request, admin.id, "verify");
  if (user instanceof Response) return user;
  if (user.emailVerified)
    return customerError("The email is already verified.", 409);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { emailVerified: true },
    });
    await audit(
      {
        action: "customer.verify_email",
        targetType: "user",
        targetId: user.id,
        before: { emailVerified: false },
        after: { emailVerified: true },
      },
      tx,
    );
  });
  return { ok: true };
});
