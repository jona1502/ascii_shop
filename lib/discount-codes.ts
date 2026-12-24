// Everything the shop asks Stripe about discount codes. Stripe is the only
// place where codes are stored.
import Stripe from "stripe";
import {
  toDiscountCode,
  type CodeInput,
  type DiscountCode,
} from "@/lib/discount-code-rules";
import { getStripe } from "@/lib/stripe";
import { shopStripe } from "@/lib/stripe-mode";

const coupon = "promotion.coupon";
const pageSize = 100;
const maxPages = 5;

/** A message for the admin that holds nothing Stripe or the key said. */
export class DiscountError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

function describe(error: unknown) {
  if (error instanceof DiscountError) return error;
  // Only the type and code: Stripe's messages can name the key.
  console.error("[discounts] Stripe request failed", {
    type: error instanceof Stripe.errors.StripeError ? error.type : "Unknown",
    code: error instanceof Stripe.errors.StripeError ? error.code : undefined,
  });
  if (error instanceof Stripe.errors.StripePermissionError)
    return new DiscountError(
      "The Stripe key lacks a permission. A restricted key needs write access to Coupons and Promotion Codes.",
    );
  if (error instanceof Stripe.errors.StripeAuthenticationError)
    return new DiscountError("Stripe rejected the key of the shop.");
  if (error instanceof Stripe.errors.StripeConnectionError)
    return new DiscountError("Stripe could not be reached. Try again later.");
  return new DiscountError("Stripe refused the request. See the server log.");
}

function client() {
  if (!shopStripe(process.env).mode)
    throw new DiscountError(
      "Stripe is not configured. See System health under Settings.",
      503,
    );
  return getStripe();
}

async function guard<T>(run: (stripe: Stripe) => Promise<T>) {
  try {
    return await run(client());
  } catch (error) {
    throw describe(error);
  }
}

/** All promotion codes of the Stripe account, newest first. */
export function listDiscountCodes() {
  return guard(async (stripe) => {
    const codes: DiscountCode[] = [];
    let after: string | undefined;
    for (let page = 0; page < maxPages; page++) {
      const result = await stripe.promotionCodes.list({
        limit: pageSize,
        expand: [`data.${coupon}`],
        ...(after ? { starting_after: after } : {}),
      });
      codes.push(...result.data.map((entry) => toDiscountCode(entry)));
      if (!result.has_more) return { codes, truncated: false };
      after = result.data.at(-1)?.id;
    }
    return { codes, truncated: true };
  });
}

/** Creates the coupon and its code. Repeats with one `requestId` create once. */
export function createDiscountCode(input: CodeInput) {
  return guard(async (stripe) => {
    const made = await stripe.coupons.create(
      {
        percent_off: input.percent,
        duration: "once",
        name: `${input.percent}% off`,
        metadata: { source: "ascii-shop" },
      },
      { idempotencyKey: `discount-coupon-${input.requestId}` },
    );
    try {
      const code = await stripe.promotionCodes.create(
        {
          promotion: { type: "coupon", coupon: made.id },
          code: input.code,
          ...(input.expiresAt ? { expires_at: input.expiresAt } : {}),
          ...(input.maxRedemptions
            ? { max_redemptions: input.maxRedemptions }
            : {}),
          ...(input.firstOrderOnly
            ? { restrictions: { first_time_transaction: true } }
            : {}),
        },
        { idempotencyKey: `discount-code-${input.requestId}` },
      );
      return { id: code.id, code: code.code };
    } catch (error) {
      // A twin of this request is still running and needs the coupon.
      if (
        error instanceof Stripe.errors.StripeError &&
        (error.statusCode === 409 ||
          error instanceof Stripe.errors.StripeIdempotencyError)
      )
        throw new DiscountError(
          "This code is already being created. Reload the page.",
          409,
        );
      await stripe.coupons.del(made.id).catch(() => {
        console.warn("[discounts] an unused coupon stays in Stripe", {
          coupon: made.id,
        });
      });
      if (error instanceof Stripe.errors.StripeInvalidRequestError) {
        const taken = await stripe.promotionCodes.list({
          code: input.code,
          active: true,
          limit: 1,
        });
        if (taken.data.length)
          throw new DiscountError(
            "An active code with this name already exists.",
            409,
          );
      }
      throw error;
    }
  });
}

/** Switches a code on or off, where Stripe allows it. */
export function setDiscountCodeActive(id: string, active: boolean) {
  return guard(async (stripe) => {
    const current = toDiscountCode(
      await stripe.promotionCodes.retrieve(id, { expand: [coupon] }),
    );
    if (active ? !current.canActivate : !current.canDeactivate)
      throw new DiscountError(
        active
          ? "This code cannot be activated again. Create a new one."
          : "This code is not active.",
        409,
      );
    try {
      await stripe.promotionCodes.update(id, { active });
    } catch (error) {
      // Such as a second active code with the same name.
      if (active && error instanceof Stripe.errors.StripeInvalidRequestError)
        throw new DiscountError(
          "Stripe did not activate this code. Is another code with this name active?",
          409,
        );
      throw error;
    }
    return { id, code: current.code };
  });
}

/** For the banner: one quick question, no retries. Throws on any doubt. */
export async function discountCodeState(id: string) {
  const source = await client().promotionCodes.retrieve(
    id,
    { expand: [coupon] },
    { timeout: 2_000, maxNetworkRetries: 0 },
  );
  const { usable, expiresAt } = toDiscountCode(source);
  return { usable, expiresAt: expiresAt === null ? null : expiresAt * 1000 };
}
