import { adminRoute } from "@/lib/admin-action";
import { endOtherAdminSessions } from "@/lib/admin-sessions";
import { getSession } from "@/lib/auth";

const signedOut = () =>
  Response.json({ error: "Sign in required." }, { status: 401 });

export const POST = adminRoute(async ({ admin, audit }) => {
  const current = await getSession();
  if (!current) return signedOut();
  const ended = await endOtherAdminSessions(admin, current.session.id, audit);
  if (ended === null) return signedOut();
  return { ok: true, ended };
});
