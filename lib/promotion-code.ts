import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";

/**
 * The code a customer entered for this session, or null if Stripe does not
 * say. Only for display, so a failing request never holds up the order.
 */
export async function promotionCodeOf(checkout: Stripe.Checkout.Session) {
  try {
    let promotion = checkout.discounts?.find(
      (entry) => entry.promotion_code,
    )?.promotion_code;
    if (!promotion) {
      const session = await getStripe().checkout.sessions.retrieve(
        checkout.id,
        { expand: ["total_details.breakdown"] },
      );
      promotion = session.total_details?.breakdown?.discounts.find(
        (entry) => entry.discount.promotion_code,
      )?.discount.promotion_code;
    }
    if (!promotion) return null;
    if (typeof promotion !== "string") return promotion.code;
    return (await getStripe().promotionCodes.retrieve(promotion)).code;
  } catch (error) {
    console.warn("The discount code of an order could not be read", {
      stripeSessionId: checkout.id,
      error: error instanceof Error ? error.message : "Unknown error",
    });
    return null;
  }
}
