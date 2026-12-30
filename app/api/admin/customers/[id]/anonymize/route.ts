import { adminRoute } from "@/lib/admin-action";
import { anonymizeCustomer } from "@/lib/customer-anonymize";
import { discardFiles } from "@/lib/custom-files";
import { customerError, resolveCustomer } from "@/lib/customer-target";
import { notifyOperator } from "@/lib/notify";

/**
 * Irreversible. Body: { confirm: <the customer's current email> }, so a
 * stray request cannot anonymize an account.
 */
export const POST = adminRoute(async ({ request, admin, body, audit }) => {
  const user = await resolveCustomer(request, admin.id, "anonymize");
  if (user instanceof Response) return user;

  const result = await anonymizeCustomer(user.id, body.confirm, audit);
  if (result === "notfound") return customerError("Customer not found.", 404);
  if (result === "already")
    return customerError("This account is already anonymized.", 409);
  if (result === "mismatch")
    return customerError("Confirmation does not match the email.", 400);
  if (result === "unchecked")
    return customerError(
      "Stripe could not be asked about an open payment of this account. Nothing was changed, try again later.",
      503,
    );
  // Internal: the objects are deleted here, after the commit.
  const { attachmentKeys, unfulfilled, paidDrafts, ...counts } = result;
  void discardFiles(attachmentKeys);
  for (const detail of [...unfulfilled, ...paidDrafts])
    notifyOperator("custom-abandoned", detail);
  return { ok: true, ...counts };
});
