import { parseJsonObject } from "@/lib/admin-request";
import { getSession } from "@/lib/auth";
import { chatForCustomer, markSeen } from "@/lib/custom-chat";
import { hasShopOrigin } from "@/lib/origin";

type Context = { params: Promise<{ id: string }> };

const answer = (body: object, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

/** The chat of the signed-in owner. Unknown and foreign ids answer alike. */
async function ownChat(params: Context["params"]) {
  const session = await getSession();
  if (!session?.user.emailVerified)
    return answer({ error: "Sign in required." }, 401);
  const { id } = await params;
  const view = await chatForCustomer(id, session.user.id);
  if (!view) return answer({ error: "Not found." }, 404);
  return { id, userId: session.user.id, view };
}

/** Polled by the open chat. */
export async function GET(_request: Request, { params }: Context) {
  const chat = await ownChat(params);
  return chat instanceof Response ? chat : answer(chat.view);
}

/** Marks the chat read. Body: { upTo: time of the newest message shown }. */
export async function POST(request: Request, { params }: Context) {
  if (!hasShopOrigin(request))
    return answer({ error: "Invalid origin." }, 403);
  const chat = await ownChat(params);
  if (chat instanceof Response) return chat;
  const body = parseJsonObject(await request.text());
  if (!body) return answer({ error: "Invalid JSON body." }, 400);
  await markSeen(chat.id, "CUSTOMER", body.upTo, undefined, chat.userId);
  return answer({ ok: true });
}
