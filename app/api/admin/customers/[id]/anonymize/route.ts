import { adminRoute } from "@/lib/admin-action";
import { anonymizeCustomer } from "@/lib/customer-anonymize";
import { customerError, resolveCustomer } from "@/lib/customer-target";

/**
 * Irreversible. Body: { confirm: <the customer's current email> }, so a
 * stray request cannot anonymize an account.
 */
export const POST = adminRoute(async ({ request, admin, body, audit }) => {
  const user = await resolveCustomer(request, admin.id, "anonymize");
  if (user instanceof Response) return user;
  if (body.confirm !== user.email)
    return customerError("Confirmation does not match the email.", 400);

  const result = await anonymizeCustomer(user, audit);
  return { ok: true, ...result };
});
