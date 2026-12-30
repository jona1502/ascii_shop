import { getSession } from "@/lib/auth";
import { sendFiles } from "@/lib/custom-files";
import { readFilesForm } from "@/lib/custom-upload-request";
import { findForUser } from "@/lib/custom-order";
import { hasShopOrigin } from "@/lib/origin";

/** One upload per account at a time, so that they cannot pile up in memory. */
const busy = new Set<string>();

const answer = (body: object, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

/**
 * A message of the customer with pictures, as multipart. A route and no server
 * action, which would cap the body at 1 MB. Text alone uses the action.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!hasShopOrigin(request))
    return answer({ error: "Invalid origin." }, 403);
  const session = await getSession();
  if (!session?.user.emailVerified)
    return answer({ error: "Sign in required." }, 401);
  const userId = session.user.id;
  const { id } = await params;
  // Before the body is read.
  if (!(await findForUser(id, userId)))
    return answer({ error: "Not found." }, 404);
  if (busy.has(userId))
    return answer({ error: "Wait for your other upload to finish." }, 429);
  busy.add(userId);
  try {
    const form = await readFilesForm(request);
    if (!form.ok) return answer({ error: form.error }, form.status);
    const result = await sendFiles({
      customOrderId: id,
      author: "CUSTOMER",
      userId,
      body: form.body,
      pictures: form.pictures,
      videos: form.videos,
    });
    return result.ok
      ? answer({ ok: true })
      : answer({ error: result.error }, 400);
  } finally {
    busy.delete(userId);
  }
}
