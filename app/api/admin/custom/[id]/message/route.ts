import { adminRoute } from "@/lib/admin-action";
import { sendMessage } from "@/lib/custom-chat";

/** A reply of the shop. Body: { body: string }. */
export const POST = adminRoute(async ({ params, body }) => {
  const result = await sendMessage({
    customOrderId: String(params.id),
    author: "SHOP",
    body: body.body,
  });
  return result.ok
    ? { ok: true }
    : Response.json({ error: result.error }, { status: 400 });
});
