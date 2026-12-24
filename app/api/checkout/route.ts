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
import { priceWithCode, tooSmallMessage } from "@/lib/discount-code-rules";
import { priceChangedMessage, quote } from "@/lib/discount-rules";
import {
  cartCode,
  FirstOrderError,
  withFirstOrderSession,
} from "@/lib/first-order";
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
import { checkoutTax, taxMode } from "@/lib/tax-mode";

export async function POST(request: Request) {
  if (!isShopOrigin(request))
    return Response.json({ error: "Invalid origin." }, { status: 403 });
  const settings = await loadSettings();
  if (!checkoutOpen(settings))
    return Response.json({ error: checkoutClosedMessage }, { status: 503 });
  const mode = taxMode(process.env);
  if (!mode) {
    console.error(
      "Checkout refused: SHOP_TAX_MODE is neither \"stripe\" nor \"none\".",
    );
    return Response.json(
      { error: "Checkout is temporarily unavailable." },
      { status: 503 },
    );
  }
  const { automaticTax, priceTax } = checkoutTax(mode);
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

  // The same rule as the cart. Never more than the customer was shown: prices
  // or discount steps may have changed since.
  const price = quote(
    items.map(({ plan }) => plan.price),
    settings.quantityDiscounts,
  );
  // A first-order code of the cart, if this customer may use it now. It comes
  // on top of the quantity discount.
  const found = await cartCode(settings, account);
  const coded =
    found?.state === "ok"
      ? { ...found, ...priceWithCode(price.prices, found.percent) }
      : null;
  const shown = (body as { expectedTotal?: unknown }).expectedTotal;
  if (typeof shown !== "number" || (coded?.total ?? price.total) > shown)
    return Response.json({ error: priceChangedMessage }, { status: 409 });
  if (coded?.tooSmall)
    return Response.json({ error: tooSmallMessage }, { status: 409 });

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
  // Without a discount the metadata is what it was before discounts existed.
  if (price.discount) metadata.discount_percent = String(price.percent);
  // The name of the code for the order: the webhook need not ask Stripe.
  if (coded) metadata.discount_code = coded.code;
  for (const [index, { entry, plan }] of items.entries()) {
    metadata[`item_${index}`] = JSON.stringify([
      entry.scene,
      entry.package,
      price.prices[index],
      ...(price.discount ? [plan.price] : []),
    ]);
  }
  const { methods, ignored } = paymentMethods(process.env);
  const create = (allowed: string[], expiresAt?: number) =>
    getStripe().checkout.sessions.create({
      mode: "payment",
      // Stripe's default for one-time payments, pinned because it decides the
      // wording of the button that binds the customer.
      submit_type: "pay",
      allowed_payment_method_types: allowed,
      automatic_tax: automaticTax,
      billing_address_collection: "required",
      success_url: `${shopOrigin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${shopOrigin}/cart`,
      ...(account?.user.emailVerified
        ? { customer_email: account.user.email }
        : {}),
      metadata,
      // Stripe does not combine these two, so the quantity discount is part
      // of the line item prices instead. With a first-order code there is no
      // field for another code on the payment page.
      ...(coded
        ? { discounts: [{ coupon: coded.couponId }], expires_at: expiresAt }
        : settings.promotionCodes
          ? { allow_promotion_codes: true }
          : {}),
      // Marks the charge as ours, so that the webhook can tell its refunds
      // from those of other payments in the Stripe account.
      payment_intent_data: { metadata: { source: checkoutSource } },
      line_items: items.map(({ product, plan }, index) => ({
        quantity: 1,
        price_data: {
          currency,
          unit_amount: price.prices[index],
          ...priceTax,
          product_data: {
            name: `${product.name} · ${plan.name}`,
            ...(price.prices[index] < plan.price
              ? { description: `${price.percent}% quantity discount included` }
              : {}),
          },
        },
      })),
    });

  async function createSession(expiresAt?: number) {
    let checkout;
    let dropped: string[] = [];
    let refused: { methods: string[]; reason: string } | undefined;
    try {
      checkout = await create(methods, expiresAt);
      dropped = notOffered(methods, checkout.payment_method_types);
    } catch (error) {
      // An extra method that Stripe refuses must not stop card customers.
      if (
        methods.length === 1 ||
        !(error instanceof Stripe.errors.StripeInvalidRequestError)
      )
        throw error;
      console.error("Stripe refused the payment methods", error.message);
      checkout = await create(["card"], expiresAt);
      refused = { methods: methods.slice(1), reason: refusalReason(error) };
    }
    return { checkout, dropped, refused };
  }

  try {
    const { checkout, dropped, refused } = coded
      ? await withFirstOrderSession(coded.userId, createSession)
      : await createSession();
    // The guarantee of the cart, checked against what Stripe really computed.
    if (coded && (checkout.amount_total ?? Infinity) > shown) {
      await getStripe().checkout.sessions.expire(checkout.id);
      console.error("Stripe's total exceeds the total the cart showed.", {
        stripeSessionId: checkout.id,
      });
      return Response.json({ error: priceChangedMessage }, { status: 409 });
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
    if (error instanceof FirstOrderError)
      return Response.json({ error: error.message }, { status: 409 });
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
