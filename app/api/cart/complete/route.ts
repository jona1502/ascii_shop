import { completeGuestCheckout, isShopOrigin } from "@/lib/cart";

export async function POST(request: Request) {
  if (!isShopOrigin(request)) return new Response(null, { status: 403 });
  const body = await request.json().catch(() => null);
  const updated =
    typeof body?.sessionId === "string" &&
    (await completeGuestCheckout(body.sessionId));
  return new Response(null, { status: updated ? 200 : 204 });
}
