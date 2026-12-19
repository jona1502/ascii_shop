import Stripe from "stripe";

export const checkoutSource = "ascii-shop-v1";
const currency = "eur";

let client: Stripe | undefined;

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !/^(?:sk|rk)_test_/.test(key)) {
    throw new Error(
      "Für den Checkout ist ein Stripe-Testschlüssel erforderlich.",
    );
  }
  return (client ??= new Stripe(key, {
    timeout: 15_000,
    maxNetworkRetries: 1,
  }));
}

export { currency };
