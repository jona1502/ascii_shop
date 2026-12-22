import Stripe from "stripe";
import { getSession } from "@/lib/auth";
import {
  rememberGuestCheckout,
  getCart,
  isShopOrigin,
  mergeGuestCart,
  resolveCartEntries,
} from "@/lib/cart";
import { consentProblem, consentText } from "@/lib/consent";
import { checkoutCampaign } from "@/lib/page-view-rules";
import { notifyOperator } from "@/lib/notify";
import {
  methodAlerts,
  notOffered,
  paymentMethods,
  refusalReason,
} from "@/lib/payment-methods";
import { loadSettings } from "@/lib/settings";
import { checkoutClosedMessage, checkoutOpen } from "@/lib/settings-rules";
import { checkoutSource, currency, getStripe } from "@/lib/stripe";

export async function POST(request: Request) {
  if (!isShopOrigin(request))
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  const settings = await loadSettings();
  if (!checkoutOpen(settings))
    return Response.json({ error: checkoutClosedMessage }, { status: 503 });
  const body: unknown = await request.json().catch(() => null);
  const problem = consentProblem(body);
  if (problem) return Response.json({ error: problem }, { status: 400 });
  await mergeGuestCart();
  const [entries, account] = await Promise.all([getCart(), getSession()]);
  if (!entries.length || entries.length > 40) {
    return Response.json(
      { error: "The cart does not contain a valid number of items." },
      { status: 400 },
    );
  }
  const items = (await resolveCartEntries(entries)).filter(
    (item) => item !== null,
  );
  if (items.length !== entries.length) {
    return Response.json(
      { error: "Please remove unavailable wallpaper packs from your cart." },
      { status: 400 },
    );
  }

  const shopOrigin = new URL(process.env.BETTER_AUTH_URL ?? request.url).origin;
  const metadata: Record<string, string> = {
    source: checkoutSource,
    consent_at: new Date().toISOString(),
    consent_text: consentText,
  };
  // Only the campaign name, and only while the owner has counting switched on.
  const channel = checkoutCampaign(
    settings.campaignPurchases,
    request.headers,
    body,
  );
  if (channel) metadata.channel = channel;
  if (account?.user.emailVerified) metadata.user_id = account.user.id;
  for (const [index, { entry, plan }] of items.entries()) {
    metadata[`item_${index}`] = JSON.stringify([
      entry.scene,
      entry.package,
      plan.price,
    ]);
  }
  const { methods, ignored } = paymentMethods(process.env);
  const create = (allowed: string[]) =>
    getStripe().checkout.sessions.create({
      mode: "payment",
      allowed_payment_method_types: allowed,
      automatic_tax: { enabled: true },
      billing_address_collection: "required",
      success_url: `${shopOrigin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${shopOrigin}/cart`,
      ...(account?.user.emailVerified
        ? { customer_email: account.user.email }
        : {}),
      metadata,
      // Marks the charge as ours, so that the webhook can tell its refunds
      // from those of other payments in the Stripe account.
      payment_intent_data: { metadata: { source: checkoutSource } },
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

  try {
    let checkout;
    let dropped: string[] = [];
    let refused: { methods: string[]; reason: string } | undefined;
    try {
      checkout = await create(methods);
      dropped = notOffered(methods, checkout.payment_method_types);
    } catch (error) {
      // An extra method that Stripe refuses must not stop card customers.
      if (
        methods.length === 1 ||
        !(error instanceof Stripe.errors.StripeInvalidRequestError)
      )
        throw error;
      console.error("Stripe refused the payment methods", error.message);
      checkout = await create(["card"]);
      refused = { methods: methods.slice(1), reason: refusalReason(error) };
    }
    for (const alert of methodAlerts({ ignored, dropped, refused })) {
      console.warn(
        `Payment methods not offered (${alert.problem}): ${alert.methods}`,
      );
      notifyOperator("payment-methods", alert);
    }
    if (!checkout.url) throw new Error("Stripe returned no checkout URL.");
    if (!account) await rememberGuestCheckout(checkout.id);
    return Response.json({ url: checkout.url });
  } catch (error) {
    console.error(
      "Stripe checkout failed",
      error instanceof Error ? error.message : error,
    );
    return Response.json(
      { error: "Checkout is temporarily unavailable." },
      { status: 503 },
    );
  }
}
