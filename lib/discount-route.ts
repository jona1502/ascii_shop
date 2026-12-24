import { DiscountError } from "@/lib/discount-codes";

/**
 * Turns a DiscountError into its answer. `fields` marks a failure the server
 * has dealt with, so the form starts a new request next time.
 */
export async function respondDiscount(run: () => Promise<Response | object>) {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof DiscountError)) throw error;
    return Response.json(
      { error: error.message, fields: {} },
      { status: error.status },
    );
  }
}
