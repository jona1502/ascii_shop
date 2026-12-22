import Stripe from "stripe";
import { parseCartEntry } from "@/lib/cart";
import { countCampaignPurchase } from "@/lib/campaign-purchases";
import { prisma } from "@/lib/db";
import { getProductsAnyStatus } from "@/lib/catalog";
import { deliverOrderMail } from "@/lib/order-delivery";
import { applyPaymentEvent, isPaymentEvent } from "@/lib/order-payment-events";
import { canDownload } from "@/lib/order-status";
import { checkoutSource, currency } from "@/lib/stripe";
import { shopStripe, webhookAction } from "@/lib/stripe-mode";
import { orderFieldsFromSession } from "@/lib/stripe-order";
import { notifyNewOrder, notifyOperator } from "@/lib/notify";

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
    throw new Error("Incomplete payment data for a shop order.");
  }

  const items = Object.entries(metadata)
    .filter(([key]) => /^item_\d+$/.test(key))
    .map(([, value]) => {
      const values: unknown = JSON.parse(value);
      if (!Array.isArray(values)) throw new Error("Invalid order item.");
      const [scene, packageId, price] = values;
      const entry = parseCartEntry({ scene, package: packageId });
      if (
        !entry ||
        typeof price !== "number" ||
        !Number.isSafeInteger(price) ||
        price <= 0
      ) {
        throw new Error("Invalid order item.");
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
    throw new Error("Order items do not match the payment.");
  }
  return {
    email,
    total,
    consentAt,
    // Missing for checkouts opened before the wording was passed on.
    consentText: metadata.consent_text || null,
    items,
    ...orderFieldsFromSession(checkout),
  };
}

async function fulfillCheckout(checkout: Stripe.Checkout.Session) {
  const purchase = purchaseDetails(checkout);
  // A scene archived while the customer was paying is still a valid order.
  const products = await getProductsAnyStatus(
    purchase.items.map((item) => item.scene),
  );
  // Replays find the order and must not count it again.
  let created = false;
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
        consentText: purchase.consentText,
        userId: account?.id,
        paymentIntentId: purchase.paymentIntentId,
        country: purchase.country,
        tax: purchase.tax,
        subtotal: purchase.subtotal,
        currency: purchase.currency,
        items: {
          create: purchase.items.map((item) => ({
            ...item,
            name: products.get(item.scene)?.name,
          })),
        },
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
    created = true;
    return saved;
  });
  if (created)
    await countCampaignPurchase(checkout.metadata?.channel, checkout.id);
  notifyNewOrder(order.id);

  // A replay must not mail an order that was refunded or disputed since.
  if (!canDownload(order) || order.mailedAt) return;
  // Throws when the mail could not be sent, so that Stripe retries.
  await deliverOrderMail(order.id);
}

function isHandled(event: Stripe.Event) {
  // Refunds and disputes are matched to an order by their payment intent.
  if (isPaymentEvent(event)) return true;
  if (event.type !== "checkout.session.completed") return false;
  const checkout = event.data.object;
  return (
    checkout.mode === "payment" &&
    checkout.payment_status === "paid" &&
    checkout.metadata?.source === checkoutSource
  );
}

/** Keeps an event that was not applied visible on the health page. */
async function recordRefused(event: Stripe.Event) {
  const refusedLivemode = event.livemode;
  try {
    await prisma.stripeEvent.upsert({
      where: { id: event.id },
      create: { id: event.id, type: event.type, refusedLivemode },
      update: { refusedLivemode },
    });
  } catch (error) {
    console.error("Refused Stripe event could not be recorded", {
      stripeEventId: event.id,
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
}

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signature)
    return new Response("Missing Stripe signature.", { status: 400 });
  if (!secret)
    return new Response("Stripe webhook is not configured.", {
      status: 503,
    });

  const payload = await request.text();
  let event: Stripe.Event;
  try {
    // Needs no API key, so that events are also checked while the key is
    // refused.
    event = Stripe.webhooks.constructEvent(payload, signature, secret);
  } catch {
    console.error(
      "Stripe webhook rejected: the signature does not match STRIPE_WEBHOOK_SECRET.",
    );
    return new Response("Invalid Stripe signature.", { status: 400 });
  }
  if (!isHandled(event)) return new Response(null, { status: 204 });
  const action = webhookAction(process.env, event.livemode);
  if (action !== "process") {
    console.error("Stripe event was not applied", {
      stripeEventId: event.id,
      type: event.type,
      livemode: event.livemode,
      action,
      problems: shopStripe(process.env).problems,
    });
    await recordRefused(event);
    // A 2xx ends the retries, so it is only given when no money moved.
    return action === "ignore"
      ? new Response(null, { status: 204 })
      : new Response("The shop does not accept events of this mode.", {
          status: 503,
        });
  }
  try {
    const known = await prisma.stripeEvent.findUnique({
      where: { id: event.id },
      select: { processedAt: true },
    });
    if (known?.processedAt) return new Response(null, { status: 200 });
    await prisma.stripeEvent.upsert({
      where: { id: event.id },
      create: { id: event.id, type: event.type },
      // Accepted now, even if it was refused before: it must not show as
      // "not applied" when a later step fails.
      update: { refusedLivemode: null },
    });
    if (event.type === "checkout.session.completed") {
      await fulfillCheckout(event.data.object);
    } else if (
      isPaymentEvent(event) &&
      (await applyPaymentEvent(event)) === "retry"
    ) {
      // Left unprocessed: the order is created by the checkout event.
      return new Response("The order is not stored yet.", { status: 503 });
    }
    await prisma.stripeEvent.update({
      where: { id: event.id },
      data: { processedAt: new Date() },
    });
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("Stripe event could not be processed", {
      stripeEventId: event.id,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    notifyOperator("webhook", { stripeEventId: event.id });
    return new Response("Event could not be processed.", {
      status: 500,
    });
  }
}
