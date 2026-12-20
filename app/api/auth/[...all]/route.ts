import { getAuth } from "@/lib/auth";
import { isBannedUser } from "@/lib/session-rules";

export const runtime = "nodejs";

/**
 * The client asks /api/auth/get-session who is signed in. A banned user with
 * a surviving cookie must get null there too, like in getSession().
 */
async function hideBannedSession(response: Response) {
  if (!response.ok) return response;
  const data = await response.clone().json().catch(() => undefined);
  if (data && isBannedUser(data.user)) return Response.json(null);
  return response;
}

export async function GET(request: Request) {
  const response = await getAuth().handler(request);
  if (new URL(request.url).pathname.endsWith("/get-session"))
    return hideBannedSession(response);
  return response;
}

export function POST(request: Request) {
  return getAuth().handler(request);
}
