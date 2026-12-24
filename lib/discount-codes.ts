// Everything the shop asks Stripe about discount codes. Stripe is the only
// place where codes are stored.
import Stripe from "stripe";
import {
  couponToDiscountCode,
  firstOrderId,
  firstOrderPrefix,
  isFirstOrderCoupon,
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

/** Follows Stripe's pages; true in `truncated` if there are more. */
async function all<T extends { id: string }>(
  read: (after: { starting_after?: string }) => Promise<Stripe.ApiList<T>>,
) {
  const data: T[] = [];
  let after: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const result = await read(after ? { starting_after: after } : {});
    data.push(...result.data);
    if (!result.has_more) return { data, truncated: false };
    after = result.data.at(-1)?.id;
  }
  return { data, truncated: true };
}

/**
 * All codes of the Stripe account: first-order coupons and promotion codes,
 * each newest first.
 */
export function listDiscountCodes() {
  return guard(async (stripe) => {
    const [coupons, promotions] = await Promise.all([
      all((after) => stripe.coupons.list({ limit: pageSize, ...after })),
      all((after) =>
        stripe.promotionCodes.list({
          limit: pageSize,
          expand: [`data.${coupon}`],
          ...after,
        }),
      ),
    ]);
    const codes: DiscountCode[] = [
      ...coupons.data
        .filter(isFirstOrderCoupon)
        .map((entry) => couponToDiscountCode(entry)),
      ...promotions.data.map((entry) => toDiscountCode(entry)),
    ];
    return { codes, truncated: coupons.truncated || promotions.truncated };
  });
}

const missing = (error: unknown) =>
  error instanceof Stripe.errors.StripeError &&
  error.code === "resource_missing";

/** The coupon of a first-order code, or null if there is none. */
async function firstOrderCoupon(
  stripe: Stripe,
  id: string,
  options?: Stripe.RequestOptions,
) {
  try {
    const found = await stripe.coupons.retrieve(id, {}, options);
    return isFirstOrderCoupon(found) ? found : null;
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
}

const taken = () =>
  new DiscountError("An active code with this name already exists.", 409);

/**
 * A first-order code: a coupon the shop applies itself, without a promotion
 * code that could be typed on Stripe's page.
 */
async function createFirstOrderCode(stripe: Stripe, input: CodeInput) {
  const open = await stripe.promotionCodes.list({
    code: input.code,
    active: true,
    limit: 1,
  });
  if (open.data.length) throw taken();
  try {
    const made = await stripe.coupons.create(
      {
        id: firstOrderId(input.code),
        percent_off: input.percent,
        duration: "once",
        // Shown to the customer on the payment page.
        name: input.code,
        ...(input.expiresAt ? { redeem_by: input.expiresAt } : {}),
        ...(input.maxRedemptions
          ? { max_redemptions: input.maxRedemptions }
          : {}),
        metadata: {
          source: "ascii-shop",
          kind: "first_order",
          code: input.code,
          active: "true",
        },
      },
      { idempotencyKey: `discount-first-${input.requestId}` },
    );
    return { id: made.id, code: input.code };
  } catch (error) {
    if (
      error instanceof Stripe.errors.StripeError &&
      error.code === "resource_already_exists"
    )
      throw new DiscountError(
        "A first-order code with this name exists already. Activate it, or choose another name.",
        409,
      );
    throw error;
  }
}

/** Creates the coupon and its code. Repeats with one `requestId` create once. */
export function createDiscountCode(input: CodeInput) {
  return guard(async (stripe) => {
    if (input.firstOrderOnly) return createFirstOrderCode(stripe, input);
    const twin = await firstOrderCoupon(stripe, firstOrderId(input.code));
    if (twin && couponToDiscountCode(twin).usable) throw taken();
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
        const existing = await stripe.promotionCodes.list({
          code: input.code,
          active: true,
          limit: 1,
        });
        if (existing.data.length) throw taken();
      }
      throw error;
    }
  });
}

const refuseChange = (active: boolean) =>
  new DiscountError(
    active
      ? "This code cannot be activated again. Create a new one."
      : "This code is not active.",
    409,
  );

/** A coupon cannot be deactivated in Stripe, so the shop marks it. */
async function setFirstOrderActive(stripe: Stripe, id: string, active: boolean) {
  const found = await firstOrderCoupon(stripe, id);
  const current = found && couponToDiscountCode(found);
  if (!current || (active ? !current.canActivate : !current.canDeactivate))
    throw refuseChange(active);
  await stripe.coupons.update(id, { metadata: { active: String(active) } });
  return { id, code: current.code };
}

/** Switches a code on or off, where Stripe allows it. */
export function setDiscountCodeActive(id: string, active: boolean) {
  return guard(async (stripe) => {
    if (id.startsWith(firstOrderPrefix))
      return setFirstOrderActive(stripe, id, active);
    const current = toDiscountCode(
      await stripe.promotionCodes.retrieve(id, { expand: [coupon] }),
    );
    if (active ? !current.canActivate : !current.canDeactivate)
      throw refuseChange(active);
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
  const quick = { timeout: 2_000, maxNetworkRetries: 0 };
  let found: DiscountCode | null;
  if (id.startsWith(firstOrderPrefix)) {
    const stored = await firstOrderCoupon(client(), id, quick);
    found = stored && couponToDiscountCode(stored);
  } else
    found = toDiscountCode(
      await client().promotionCodes.retrieve(id, { expand: [coupon] }, quick),
    );
  return {
    usable: found?.usable ?? false,
    expiresAt: found?.expiresAt ? found.expiresAt * 1000 : null,
  };
}

/**
 * The first-order code a customer typed, or null if there is no usable one.
 * Throws if Stripe cannot say.
 */
export async function findFirstOrderCode(code: string) {
  const id = firstOrderId(code);
  const found = await firstOrderCoupon(client(), id, {
    timeout: 5_000,
    maxNetworkRetries: 1,
  });
  if (!found?.percent_off || !couponToDiscountCode(found).usable) return null;
  return { id, code, percent: found.percent_off };
}
