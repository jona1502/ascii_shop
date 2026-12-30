// Server only: from a filled in brief to a Stripe Checkout Session. One account
// has at most one unpaid draft and that draft one session that can be paid.
import type Stripe from "stripe";
import {
  customConsentProblem,
  customSessionSeconds,
} from "@/lib/custom-checkout-rules";
import { countOpen, createDraft, withinCustomLimit } from "@/lib/custom-order";
import {
  checkBrief,
  customConsentText,
  customItemName,
  customPath,
  customPriceCents,
  customScene,
  readBrief,
  type Brief,
} from "@/lib/custom-order-rules";
import { prisma } from "@/lib/db";
import { priceChangedMessage } from "@/lib/discount-rules";
import {
  checkoutClosedMessage,
  checkoutOpen,
  type Settings,
} from "@/lib/settings-rules";
import { checkoutSource, currency, getStripe } from "@/lib/stripe";
import { shopStripe, type StripeEnv } from "@/lib/stripe-mode";
import { checkoutTax, taxMode, type TaxMode } from "@/lib/tax-mode";

export const unavailableMessage = "Checkout is temporarily unavailable.";
export const fullMessage =
  "We are fully booked right now. Please try again in a few days.";
export const alreadyPaidMessage =
  "You have already paid for this request. It shows up in your account in a moment.";

type Account = {
  user: { id: string; email: string; emailVerified: boolean };
} | null;

export type CustomCheckoutInput = {
  /** The request comes from a page of the shop. */
  originOk: boolean;
  settings: Settings;
  env: StripeEnv;
  account: Account;
  body: unknown;
  shopOrigin: string;
};

type Dependencies = {
  db: typeof prisma;
  stripe: () => Stripe;
  limit: (userId: string) => Promise<boolean>;
};

const dependencies: Dependencies = {
  db: prisma,
  stripe: getStripe,
  limit: (userId) => withinCustomLimit("order", userId),
};

const refuse = (status: number, error: string, extra: object = {}) => ({
  status,
  body: { error, ...extra },
});

/**
 * Ends a session that must not be paid any more. False if it has been paid
 * already.
 */
async function closeSession(stripe: Stripe, id: string) {
  const { sessions } = stripe.checkout;
  let status;
  try {
    status = (await sessions.retrieve(id)).status;
  } catch (error) {
    // A session of another Stripe account or mode cannot be paid here.
    if ((error as { code?: string }).code === "resource_missing") return true;
    throw error;
  }
  if (status === "open") {
    try {
      await sessions.expire(id);
      return true;
    } catch (error) {
      // Paid or expired in this very moment.
      status = (await sessions.retrieve(id)).status;
      if (status === "open") throw error;
    }
  }
  return status !== "complete";
}

async function startSession(
  input: CustomCheckoutInput & { account: NonNullable<Account> },
  brief: Brief,
  mode: TaxMode,
  { db, stripe }: Dependencies,
) {
  const { user } = input.account;
  const { shopOrigin } = input;
  const { automaticTax, priceTax } = checkoutTax(mode);
  return db.$transaction(
    async (tx) => {
      // Two requests of one account must not each make a draft or a session.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`custom-checkout:${user.id}`}, 0))`;
      let draft = await tx.customOrder.findFirst({
        where: { userId: user.id, status: "DRAFT" },
        orderBy: { createdAt: "desc" },
      });
      if (draft) {
        // The webhook writes the same row when a payment arrives.
        await tx.$queryRaw`SELECT 1 FROM "CustomOrder" WHERE "id" = ${draft.id} FOR UPDATE`;
        draft = await tx.customOrder.findUnique({ where: { id: draft.id } });
        if (draft && draft.status !== "DRAFT") return "paid" as const;
      }
      const previous = draft?.stripeSessionId;
      if (previous && !(await closeSession(stripe(), previous))) {
        // Refunded by the operator: that draft is done with, a new one starts.
        const refunded = await tx.order.findFirst({
          where: { stripeSessionId: previous, status: "REFUNDED" },
          select: { id: true },
        });
        if (!refunded) return "paid" as const;
        draft = null;
      }
      draft = draft
        ? await tx.customOrder.update({
            where: { id: draft.id },
            data: { ...brief, priceCents: customPriceCents },
          })
        : await createDraft(user.id, brief, tx);

      const session = await stripe().checkout.sessions.create({
        mode: "payment",
        submit_type: "pay",
        // Cards only: the work starts with the money, not with a promise.
        allowed_payment_method_types: ["card"],
        automatic_tax: automaticTax,
        billing_address_collection: "required",
        success_url: `${shopOrigin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${shopOrigin}${customPath}?cancelled=1`,
        customer_email: user.email,
        expires_at: Math.floor(Date.now() / 1000) + customSessionSeconds,
        metadata: {
          source: checkoutSource,
          consent_at: new Date().toISOString(),
          consent_text: customConsentText,
          user_id: user.id,
          item_0: JSON.stringify([
            customScene(draft.id),
            "komplett",
            draft.priceCents,
          ]),
          custom_order_id: draft.id,
        },
        payment_intent_data: { metadata: { source: checkoutSource } },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency,
              unit_amount: draft.priceCents,
              ...priceTax,
              product_data: { name: customItemName },
            },
          },
        ],
      });
      if (!session.url) throw new Error("Stripe returned no checkout URL.");
      await tx.customOrder.update({
        where: { id: draft.id },
        data: { stripeSessionId: session.id },
      });
      // Handed out only after the commit, so no session is paid unrecorded.
      return { url: session.url };
    },
    // Several requests to Stripe.
    { timeout: 55_000 },
  );
}

/** The answer to the form of /custom. */
export async function startCustomCheckout(
  input: CustomCheckoutInput,
  deps: Dependencies = dependencies,
) {
  const { settings, env, account, body } = input;
  if (!input.originOk) return refuse(403, "Invalid origin.");
  if (!settings.customOrders) return refuse(404, "Not found.");
  if (!checkoutOpen(settings)) return refuse(503, checkoutClosedMessage);
  const mode = taxMode(env);
  if (!mode || !shopStripe(env).mode) {
    console.error(
      "Custom checkout refused: check SHOP_TAX_MODE and the Stripe settings.",
    );
    return refuse(503, unavailableMessage);
  }
  if (!account) return refuse(401, "Please sign in to order.");
  if (!account.user.emailVerified)
    return refuse(403, "Please confirm your email address to order.");

  const given = (body ?? {}) as Record<string, unknown>;
  const values = readBrief((field) => given[field]);
  const errors = checkBrief(values);
  if (Object.keys(errors).length)
    return refuse(400, "Please check the form.", { errors });
  const consent = customConsentProblem(body);
  if (consent) return refuse(400, consent, { errors: { consent } });
  // Never more than the page showed.
  if (given.expectedTotal !== customPriceCents)
    return refuse(409, priceChangedMessage);

  if ((await countOpen(deps.db)) >= settings.customOrderLimit)
    return refuse(409, fullMessage);
  if (!(await deps.limit(account.user.id)))
    return refuse(429, "Too many attempts. Please try again in an hour.");

  const brief: Brief = {
    motif: values.motif,
    description: values.description,
    screen: values.screen,
  };
  try {
    const result = await startSession({ ...input, account }, brief, mode, deps);
    if (result === "paid")
      return refuse(409, alreadyPaidMessage, { account: "/account/orders" });
    return { status: 200, body: { url: result.url } };
  } catch (error) {
    console.error(
      "Custom checkout failed",
      error instanceof Error ? error.message : "Unknown error",
    );
    return refuse(503, unavailableMessage);
  }
}
