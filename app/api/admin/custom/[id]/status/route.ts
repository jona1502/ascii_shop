import { adminRoute } from "@/lib/admin-action";
import { changeStatus } from "@/lib/custom-chat";

/** A status button. Body: { action: "preview" | "reopen" }. */
export const POST = adminRoute(async ({ params, body, audit }) => {
  const { action } = body;
  if (action !== "preview" && action !== "reopen")
    return Response.json({ error: "Unknown action." }, { status: 400 });
  return (await changeStatus(String(params.id), action, audit))
    ? { ok: true }
    : Response.json(
        { error: "The order has changed. Check its status and try again." },
        { status: 409 },
      );
});
