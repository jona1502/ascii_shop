import { isShopOrigin, mergeGuestCart } from "@/lib/cart";

export async function POST(request: Request) {
  if (!isShopOrigin(request))
    return Response.json({ error: "Ungültige Herkunft." }, { status: 403 });
  await mergeGuestCart();
  return new Response(null, { status: 204 });
}
