import { adminRoute } from "@/lib/admin-action";
import { markSeen } from "@/lib/custom-chat";

/** Marks the chat read by the shop. Body: { upTo: string }. */
export const POST = adminRoute(async ({ params, body }) => {
  await markSeen(String(params.id), "SHOP", body.upTo);
  return { ok: true };
});
