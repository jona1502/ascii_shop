import {
  addToCart,
  CartError,
  getCart,
  isShopOrigin,
  parseCartEntry,
  removeFromCart,
} from "@/lib/cart";

export async function GET() {
  const items = await getCart();
  return Response.json({ items, count: items.length });
}

async function update(request: Request, mutate: typeof addToCart) {
  if (!isShopOrigin(request))
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  const body: unknown = await request.json().catch(() => null);
  const entry = parseCartEntry(body);
  if (!entry)
    return Response.json({ error: "Invalid wallpaper pack." }, { status: 400 });
  try {
    await mutate(entry);
    return GET();
  } catch (error) {
    if (error instanceof CartError)
      return Response.json({ error: error.message }, { status: 400 });
    throw error;
  }
}

export function POST(request: Request) {
  return update(request, addToCart);
}

export function DELETE(request: Request) {
  return update(request, removeFromCart);
}
