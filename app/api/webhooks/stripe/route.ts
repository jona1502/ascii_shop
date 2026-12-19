import type Stripe from "stripe";
import { parseCartEntry } from "@/lib/cart";
import { prisma } from "@/lib/db";
import { sendOrderMail } from "@/lib/email";
import { checkoutSource, currency, getStripe } from "@/lib/stripe";

function purchaseDetails(checkout: Stripe.Checkout.Session) {
  const metadata = checkout.metadata ?? {};
  const consentAt = new Date(metadata.consent_at);
  const email = checkout.customer_details?.email?.trim().toLowerCase();
  const total = checkout.amount_total;
  if (
    !email ||
    total === null ||
    checkout.currency !== currency ||
    Number.isNaN(consentAt.getTime())
  ) {
    throw new Error("Unvollständige Zahlungsdaten für eine Shop-Bestellung.");
  }

  const items = Object.entries(metadata)
    .filter(([key]) => /^item_\d+$/.test(key))
    .map(([, value]) => {
      const values: unknown = JSON.parse(value);
      if (!Array.isArray(values)) throw new Error("Ungültige Bestellposition.");
      const [scene, packageId, price] = values;
      const entry = parseCartEntry({ scene, package: packageId });
      if (
        !entry ||
        typeof price !== "number" ||
        !Number.isSafeInteger(price) ||
        price <= 0
      ) {
        throw new Error("Ungültige Bestellposition.");
      }
      return { ...entry, price };
    });
  const distinct = new Set(
    items.map((item) => `${item.scene}:${item.package}`),
  );
  if (
    !items.length ||
    distinct.size !== items.length ||
    items.reduce((sum, item) => sum + item.price, 0) !== total
  ) {
    throw new Error("Bestellpositionen stimmen nicht mit der Zahlung überein.");
  }
  return { email, total, consentAt, items };
}

async function fulfillCheckout(checkout: Stripe.Checkout.Session) {
  const purchase = purchaseDetails(checkout);
  const order = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${checkout.id}, 0))`;
    const existing = await tx.order.findUnique({
      where: { stripeSessionId: checkout.id },
    });
    if (existing) return existing;

    const account = await tx.user.findFirst({
      where: {
        emailVerified: true,
        email: { equals: purchase.email, mode: "insensitive" },
      },
      select: { id: true },
    });
    const saved = await tx.order.create({
      data: {
        stripeSessionId: checkout.id,
        status: "PAID",
        email: purchase.email,
        total: purchase.total,
        consentAt: purchase.consentAt,
        userId: account?.id,
        items: { create: purchase.items },
      },
    });

    const checkoutUserId = checkout.metadata?.user_id;
    if (checkoutUserId) {
      await tx.cartItem.deleteMany({
        where: {
          cart: { userId: checkoutUserId },
          OR: purchase.items.map(({ scene, package: packageId }) => ({
            scene,
            package: packageId,
          })),
        },
      });
    }
    return saved;
  });

  if (order.status !== "PAID" || order.mailedAt) return;
  await prisma.$transaction(
    async (tx) => {
      // Stripe can retry while an earlier delivery still has an email in flight.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${checkout.id}, 0))`;
      const current = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
      });
      if (current.status !== "PAID" || current.mailedAt) return;
      await sendOrderMail(order.id);
      await tx.order.update({
        where: { id: order.id },
        data: { mailedAt: new Date() },
      });
    },
    { timeout: 55_000 },
  );
}

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signature)
    return new Response("Fehlende Stripe-Signatur.", { status: 400 });
  if (!secret)
    return new Response("Stripe-Webhook ist nicht konfiguriert.", {
      status: 503,
    });

  const payload = await request.text();
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(payload, signature, secret);
  } catch {
    return new Response("Ungültige Stripe-Signatur.", { status: 400 });
  }
  if (event.livemode || event.type !== "checkout.session.completed")
    return new Response(null, { status: 204 });
  const checkout = event.data.object;
  if (
    checkout.mode !== "payment" ||
    checkout.payment_status !== "paid" ||
    checkout.metadata?.source !== checkoutSource
  )
    return new Response(null, { status: 204 });
  try {
    await fulfillCheckout(checkout);
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("Shop-Bestellung konnte nicht verarbeitet werden", {
      stripeEventId: event.id,
      error: error instanceof Error ? error.message : "Unbekannter Fehler",
    });
    return new Response("Bestellung konnte nicht verarbeitet werden.", {
      status: 500,
    });
  }
}
