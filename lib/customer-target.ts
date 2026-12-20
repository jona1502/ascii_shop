import {
  customerIdFromPath,
  guardTarget,
  type CustomerAction,
} from "@/lib/customer-rules";
import { prisma } from "@/lib/db";

function fail(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

/**
 * Loads the customer of /api/admin/customers/<id>/... and checks that the
 * action is allowed on it. Returns the user, or the error Response to send.
 * adminRoute hands no route params to the handler, so the id comes from the
 * URL path.
 */
export async function resolveCustomer(
  request: Request,
  adminId: string,
  action: CustomerAction,
) {
  const id = customerIdFromPath(new URL(request.url).pathname);
  const user = id
    ? await prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          email: true,
          role: true,
          emailVerified: true,
          banned: true,
          banReason: true,
        },
      })
    : null;
  if (!user) return fail("Customer not found.", 404);
  const reason = guardTarget(adminId, user, action);
  if (reason) return fail(reason, 409);
  return user;
}

export { fail as customerError };
