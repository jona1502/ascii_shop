import { getSession } from "@/lib/auth";
import {
  rememberGuestCheckout,
  getCart,
  isShopOrigin,
  mergeGuestCart,
  resolveCartEntry,
} from "@/lib/cart";
import { checkoutSource, currency, getStripe } from "@/lib/stripe";

export async function POST(request: Request) {
  if (!isShopOrigin(request))
    return Response.json({ error: "Ungültige Herkunft." }, { status: 403 });
  const body: unknown = await request.json().catch(() => null);
  if (
    !body ||
    typeof body !== "object" ||
    !("consent" in body) ||
    body.consent !== true
  ) {
    return Response.json(
      {
        error:
          "Bitte bestätige die sofortige Lieferung und das Erlöschen des Widerrufsrechts.",
      },
      { status: 400 },
    );
  }
  await mergeGuestCart();
  const [entries, account] = await Promise.all([getCart(), getSession()]);
  if (!entries.length || entries.length > 40) {
    return Response.json(
      { error: "Der Warenkorb enthält keine gültige Anzahl an Positionen." },
      { status: 400 },
    );
  }
  const items = entries.map(resolveCartEntry).filter((item) => item !== null);
  if (items.length !== entries.length) {
    return Response.json(
      { error: "Bitte entferne nicht verfügbare Pakete aus dem Warenkorb." },
      { status: 400 },
    );
  }

  const shopOrigin = new URL(process.env.BETTER_AUTH_URL ?? request.url).origin;
  const metadata: Record<string, string> = {
    source: checkoutSource,
    consent_at: new Date().toISOString(),
  };
  if (account?.user.emailVerified) metadata.user_id = account.user.id;
  for (const [index, { entry, plan }] of items.entries()) {
    metadata[`item_${index}`] = JSON.stringify([
      entry.scene,
      entry.package,
      plan.price,
    ]);
  }
  try {
    const checkout = await getStripe().checkout.sessions.create({
      mode: "payment",
      allowed_payment_method_types: ["card"],
      automatic_tax: { enabled: true },
      billing_address_collection: "required",
      success_url: `${shopOrigin}/checkout/erfolg?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${shopOrigin}/warenkorb`,
      ...(account?.user.emailVerified
        ? { customer_email: account.user.email }
        : {}),
      metadata,
      line_items: items.map(({ product, plan }) => ({
        quantity: 1,
        price_data: {
          currency,
          unit_amount: plan.price,
          tax_behavior: "inclusive",
          product_data: { name: `${product.name} · ${plan.name}` },
        },
      })),
    });
    if (!checkout.url) throw new Error("Stripe lieferte keine Checkout-URL.");
    if (!account) await rememberGuestCheckout(checkout.id);
    return Response.json({ url: checkout.url });
  } catch (error) {
    console.error(
      "Stripe Checkout fehlgeschlagen",
      error instanceof Error ? error.message : error,
    );
    return Response.json(
      { error: "Die Kasse ist vorübergehend nicht verfügbar." },
      { status: 503 },
    );
  }
}
