import { adminRoute } from "@/lib/admin-action";
import { customerError, resolveCustomer } from "@/lib/customer-target";
import { buildCustomerExport } from "@/lib/customers";

/** GDPR access request: all data about the customer as a JSON download. */
export const GET = adminRoute(async ({ request, admin, audit }) => {
  const user = await resolveCustomer(request, admin.id, "export");
  if (user instanceof Response) return user;
  const data = await buildCustomerExport(user.id);
  if (!data) return customerError("Customer not found.", 404);

  await audit({
    action: "customer.export",
    targetType: "user",
    targetId: user.id,
  });
  const day = data.exportedAt.slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="customer-${user.id}-${day}.json"`,
      "cache-control": "no-store",
    },
  });
}, { freshCode: true });
