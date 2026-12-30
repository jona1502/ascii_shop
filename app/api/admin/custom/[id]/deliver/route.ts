import { adminRoute } from "@/lib/admin-action";
import { deliverCustomOrder } from "@/lib/custom-handover";

/** Delivers the pack of an order. Body: { confirm?: true }. */
export const POST = adminRoute(async ({ params, body, audit }) => {
  const result = await deliverCustomOrder(
    { customOrderId: String(params.id), confirm: body.confirm === true },
    audit,
  );
  return result.ok
    ? result
    : Response.json({ error: result.error }, { status: result.status });
});
