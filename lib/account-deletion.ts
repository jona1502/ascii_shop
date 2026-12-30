// Server only: what the deletion of an account by its owner does to the custom
// orders. Anonymizing by the admin goes its own way, lib/customer-anonymize.ts.
import { eraseCustomOrders, findUnfulfilled } from "@/lib/custom-order-erase";
import { customDeletionMessage } from "@/lib/custom-order-rules";
import { prisma } from "@/lib/db";

/**
 * Refused while paid work waits for its delivery: nobody could receive it
 * afterwards. Nothing is changed then. Else the custom orders are erased, and
 * the caller deletes the objects of `attachmentKeys` after the commit.
 */
export async function eraseForDeletion(
  userId: string,
  db = prisma,
): Promise<
  | { refused: string; attachmentKeys?: never }
  | { refused?: never; attachmentKeys: string[] }
> {
  return db.$transaction(async (tx) => {
    if ((await findUnfulfilled(tx, { userId })).length)
      return { refused: customDeletionMessage };
    const { attachmentKeys } = await eraseCustomOrders(tx, { userId });
    return { attachmentKeys };
  });
}
