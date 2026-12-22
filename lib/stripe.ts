import Stripe from "stripe";
import { shopStripe } from "./stripe-mode";

export const checkoutSource = "ascii-shop-v1";
const currency = "eur";

let client: Stripe | undefined;

export function getStripe() {
  const { mode, problems } = shopStripe(process.env);
  if (!mode) throw new Error(`Stripe is not available. ${problems.join(" ")}`);
  return (client ??= new Stripe(process.env.STRIPE_SECRET_KEY!, {
    timeout: 15_000,
    maxNetworkRetries: 1,
  }));
}

export { currency };
