import { adminRoute } from "@/lib/admin-action";
import { isSessionId } from "@/lib/admin-session-rules";
import { endAdminSession } from "@/lib/admin-sessions";
import { getSession } from "@/lib/auth";

const fail = (error: string, status: number) =>
  Response.json({ error }, { status });

export const POST = adminRoute(async ({ params, admin, audit }) => {
  const { id } = params;
  const current = await getSession();
  if (id === current?.session.id)
    return fail("Sign out to end the session you are using.", 409);
  if (!isSessionId(id) || !(await endAdminSession(admin, id, audit)))
    return fail("Session not found.", 404);
  return { ok: true };
});
