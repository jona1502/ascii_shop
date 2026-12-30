import type { OrderStatus, Prisma } from "@prisma/client";
import Stripe from "stripe";
import { parseCartEntry } from "@/lib/cart";
import { countCampaignPurchase } from "@/lib/campaign-purchases";
import { customItemName, customOrderIdOf } from "@/lib/custom-order-rules";
import { openCustomOrder } from "@/lib/custom-payment";
import {
  becomesPaid,
  checkoutOutcome,
  orderStep,
  type CheckoutOutcome,
} from "@/lib/checkout-rules";
import { prisma } from "@/lib/db";
import { maxPercent, settlePayment } from "@/lib/discount-rules";
import { promotionCodeOf } from "@/lib/promotion-code";
import { sameEmail } from "@/lib/email-match";
import { getProductsAnyStatus } from "@/lib/catalog";
import { isAnonymizedAddress } from "@/lib/order-admin-rules";
import { deliverOrderMail } from "@/lib/order-delivery";
import { applyPaymentEvent, isPaymentEvent } from "@/lib/order-payment-events";
import { canDownload } from "@/lib/order-status";
import { paymentStatusOf } from "@/lib/refund-rules";
import { checkoutSource, currency } from "@/lib/stripe";
import { shopStripe, webhookAction } from "@/lib/stripe-mode";
import { orderFieldsFromSession } from "@/lib/stripe-order";
import { notifyNewOrder, notifyOperator } from "@/lib/notify";
import type { CustomPaymentProblem } from "@/lib/notify-rules";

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
      // The fourth value is only there when a quantity discount was given.
      const [scene, packageId, price, listPrice = price] = values;
      const entry = parseCartEntry({ scene, package: packageId });
      if (
        !entry ||
        typeof price !== "number" ||
        !Number.isSafeInteger(price) ||
        price <= 0 ||
        typeof listPrice !== "number" ||
        !Number.isSafeInteger(listPrice) ||
        listPrice < price
      ) {
        throw new Error("Invalid order item.");
      }
      return { ...entry, price, listPrice };
    });
  const distinct = new Set(
    items.map((item) => `${item.scene}:${item.package}`),
  );
  // Stripe reports what a promotion code took off. Nothing else may differ.
  const settled = settlePayment(
    items,
    total,
    checkout.total_details?.amount_discount ?? 0,
  );
  if (!items.length || distinct.size !== items.length || !settled) {
    throw new Error("Order items do not match the payment.");
  }
  const percent = Number(metadata.discount_percent);
  return {
    email,
    total,
    consentAt,
    // Missing for checkouts opened before the wording was passed on.
    consentText: metadata.consent_text || null,
    items: items.map((item, index) => ({
      ...item,
      price: settled.paid[index],
      listPrice: settled.discount ? item.listPrice : null,
    })),
    discount: settled.discount || null,
    codeDiscount: settled.codeDiscount || null,
    discountPercent:
      settled.discount > settled.codeDiscount &&
      Number.isInteger(percent) &&
      percent > 0 &&
      percent <= maxPercent
        ? percent
        : null,
    ...orderFieldsFromSession(checkout),
  };
}

/**
 * Stores what a checkout event says about its order and mails the downloads
 * once the payment is there. A delayed payment is stored as PENDING first.
 */
async function recordCheckout(
  checkout: Stripe.Checkout.Session,
  outcome: CheckoutOutcome,
) {
  const purchase = purchaseDetails(checkout);
  // A scene archived while the customer was paying is still a valid order.
  const products = await getProductsAnyStatus(
    purchase.items.map((item) => item.scene),
  );
  // Set only by the delivery that brings the money, never by a replay.
  let paidNow = false;
  // A custom wallpaper is a checkout of its own, with this one item.
  const custom = purchase.items.find((item) => customOrderIdOf(item.scene));
  let customProblem: CustomPaymentProblem | undefined;
  // Outside of the transaction: it asks Stripe.
  // A code the shop applied itself is named in the metadata.
  const discountCode = purchase.codeDiscount
    ? (checkout.metadata?.discount_code ?? (await promotionCodeOf(checkout)))
    : null;
  const payment = {
    paymentIntentId: purchase.paymentIntentId,
    country: purchase.country,
    tax: purchase.tax,
    subtotal: purchase.subtotal,
  };

  /**
   * Also for a payment that is still pending: with the items left in the cart,
   * a customer would easily pay for them a second time.
   */
  async function emptyCart(tx: Prisma.TransactionClient) {
    const userId = checkout.metadata?.user_id;
    if (!userId) return;
    await tx.cartItem.deleteMany({
      where: {
        cart: { userId },
        OR: purchase.items.map(({ scene, package: packageId }) => ({
          scene,
          package: packageId,
        })),
      },
    });
  }

  /**
   * Opens the job together with the order, so neither exists alone. A repeat
   * for a stored paid order opens what was left closed, for example by an
   * image from before the custom orders. Only the delivery that brings the
   * money reports a problem, so the operator hears of it once.
   */
  async function openCustom(
    tx: Prisma.TransactionClient,
    saved: { id: string; status: OrderStatus },
  ) {
    if (!custom) return;
    // Not paid, or given back.
    if (saved.status !== "PAID" && saved.status !== "PARTIALLY_REFUNDED") return;
    const result = await openCustomOrder(tx, {
      orderId: saved.id,
      status: saved.status,
      scene: custom.scene,
      price: custom.price,
      total: purchase.total,
    });
    if (!paidNow) return;
    if (result === "gone" || result === "linked" || result === "amount")
      customProblem = result;
  }

  const order = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${checkout.id}, 0))`;
    // Refunds and disputes write the same row, see order-payment-events.
    await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "stripeSessionId" = ${checkout.id} FOR UPDATE`;
    const existing = await tx.order.findUnique({
      where: { stripeSessionId: checkout.id },
    });
    const step = orderStep(existing, outcome);
    paidNow = becomesPaid(step, outcome);
    if (existing) {
      const where = { id: existing.id };
      if (step === "fail")
        return tx.order.update({
          where,
          data: { paymentFailedAt: new Date() },
        });
      if (step !== "confirm") {
        await openCustom(tx, existing);
        return existing;
      }
      if (existing.paymentFailedAt) await emptyCart(tx);
      const confirmed = await tx.order.update({
        where,
        data: {
          ...payment,
          status: paymentStatusOf(existing),
          paymentFailedAt: null,
          // An order counts from the day its money arrived, as a card order
          // does. So a period that was already reported does not change.
          createdAt: new Date(),
        },
      });
      await openCustom(tx, confirmed);
      return confirmed;
    }

    const account = await tx.user.findFirst({
      where: {
        emailVerified: true,
        email: sameEmail(purchase.email),
      },
      select: { id: true },
    });
    const saved = await tx.order.create({
      data: {
        ...payment,
        stripeSessionId: checkout.id,
        status: outcome === "paid" ? "PAID" : "PENDING",
        paymentFailedAt: outcome === "failed" ? new Date() : null,
        email: purchase.email,
        total: purchase.total,
        consentAt: purchase.consentAt,
        consentText: purchase.consentText,
        discount: purchase.discount,
        codeDiscount: purchase.codeDiscount,
        discountCode,
        discountPercent: purchase.discountPercent,
        userId: account?.id,
        currency: purchase.currency,
        items: {
          create: purchase.items.map((item) => ({
            ...item,
            name: customOrderIdOf(item.scene)
              ? customItemName
              : products.get(item.scene)?.name,
          })),
        },
      },
    });
    if (outcome !== "failed") await emptyCart(tx);
    await openCustom(tx, saved);
    return saved;
  });
  if (paidNow)
    await countCampaignPurchase(checkout.metadata?.channel, checkout.id);
  notifyNewOrder(order.id);
  if (customProblem)
    notifyOperator("custom-payment", {
      orderId: order.id,
      custom: customProblem,
    });

  // A replay must not mail an order that was refunded or disputed since, and
  // a customer anonymized while the payment was pending has no address left.
  if (
    !canDownload(order) ||
    order.mailedAt ||
    isAnonymizedAddress(order.email)
  )
    return;
  // Throws when the mail could not be sent, so that Stripe retries.
  await deliverOrderMail(order.id);
}

/** The session and outcome of a checkout event of this shop, or null. */
function shopCheckout(event: Stripe.Event) {
  if (
    event.type !== "checkout.session.completed" &&
    event.type !== "checkout.session.async_payment_succeeded" &&
    event.type !== "checkout.session.async_payment_failed"
  )
    return null;
  const checkout = event.data.object;
  if (
    checkout.mode !== "payment" ||
    checkout.metadata?.source !== checkoutSource
  )
    return null;
  const outcome = checkoutOutcome(
    event.type,
    checkout.payment_status,
    checkout.amount_total,
  );
  return outcome && { checkout, outcome };
}

function isHandled(event: Stripe.Event) {
  // Refunds and disputes are matched to an order by their payment intent.
  return isPaymentEvent(event) || shopCheckout(event) !== null;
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
    const checkoutEvent = shopCheckout(event);
    if (checkoutEvent) {
      await recordCheckout(checkoutEvent.checkout, checkoutEvent.outcome);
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
