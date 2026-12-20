import { adminRoute } from "@/lib/admin-action";
import { getAuth } from "@/lib/auth";
import { customerError, resolveCustomer } from "@/lib/customer-target";
import { prisma } from "@/lib/db";

/**
 * Sends the normal Better Auth reset mail (same link and page as "Forgot
 * password"). The mail is sent in the background, so a mail failure shows up
 * in the server log and not in this response.
 */
export const POST = adminRoute(async ({ request, admin, audit }) => {
  const user = await resolveCustomer(request, admin.id, "reset");
  if (user instanceof Response) return user;

  const credentials = await prisma.account.count({
    where: { userId: user.id, providerId: "credential" },
  });
  if (credentials === 0)
    return customerError("This account has no password to reset.", 409);

  await getAuth().api.requestPasswordReset({
    body: { email: user.email, redirectTo: "/forgot-password" },
  });
  await audit({
    action: "customer.password_reset",
    targetType: "user",
    targetId: user.id,
  });
  return { ok: true };
});
