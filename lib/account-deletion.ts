// Server only: what the deletion of an account by its owner does to the custom
// orders. Anonymizing by the admin goes its own way, lib/customer-anonymize.ts.
import type Stripe from "stripe";
import { closeDraftSessions } from "@/lib/custom-drafts";
import { eraseCustomOrders, findUnfulfilled } from "@/lib/custom-order-erase";
import {
  customDeletionMessage,
  paymentUncheckedMessage,
} from "@/lib/custom-order-rules";
import { prisma } from "@/lib/db";
import { getStripe } from "@/lib/stripe";

/**
 * Refused while paid work waits for its delivery: nobody could receive it
 * afterwards. Also refused while Stripe cannot be asked about an open payment.
 * Nothing is deleted then. Else the custom orders are erased, and
 * the caller deletes the objects of `attachmentKeys` after the commit.
 */
export async function eraseForDeletion(
  userId: string,
  stripe: () => Stripe = getStripe,
  db = prisma,
): Promise<
  | { refused: string; attachmentKeys?: never }
  | { refused?: never; attachmentKeys: string[] }
> {
  return db.$transaction(
    async (tx) => {
      const paid = await closeDraftSessions(tx, userId, stripe);
      if (!paid) return { refused: paymentUncheckedMessage };
      // After the sessions: none of them can bring a new payment now.
      if (paid.length || (await findUnfulfilled(tx, { userId })).length)
        return { refused: customDeletionMessage };
      const { attachmentKeys } = await eraseCustomOrders(tx, { userId });
      return { attachmentKeys };
    },
    // Several requests to Stripe.
    { timeout: 55_000 },
  );
}
