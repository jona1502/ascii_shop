import { adminRoute } from "@/lib/admin-action";
import { endOtherAdminSessions } from "@/lib/admin-sessions";
import { getSession } from "@/lib/auth";

export const POST = adminRoute(async ({ admin, audit }) => {
  const current = await getSession();
  if (!current)
    return Response.json({ error: "Sign in required." }, { status: 401 });
  const ended = await endOtherAdminSessions(admin, current.session.id, audit);
  return { ok: true, ended };
});
