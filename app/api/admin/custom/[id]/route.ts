import { adminRoute } from "@/lib/admin-action";
import { chatForShop } from "@/lib/custom-chat";

/** Polled by the open chat of the admin. */
export const GET = adminRoute(async ({ params }) => {
  const view = await chatForShop(String(params.id));
  return Response.json(view ?? { error: "Not found." }, {
    status: view ? 200 : 404,
    headers: { "Cache-Control": "private, no-store" },
  });
});
