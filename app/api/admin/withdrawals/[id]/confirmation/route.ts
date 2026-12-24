import { adminRoute } from "@/lib/admin-action";
import { isRemovedAddress } from "@/lib/customer-rules";
import { sendConfirmation } from "@/lib/withdrawal";
import { resolveWithdrawal } from "@/lib/withdrawal-admin";

/**
 * Sends a confirmation of receipt that never went out, also one that was held
 * back by the mail limit. A failed mail leaves no audit entry.
 */
export const POST = adminRoute(async ({ params, audit }) => {
  const withdrawal = await resolveWithdrawal(params.id);
  if (withdrawal instanceof Response) return withdrawal;
  if (withdrawal.confirmationSentAt)
    return Response.json(
      { error: "The confirmation was already sent." },
      { status: 409 },
    );
  if (isRemovedAddress(withdrawal.email))
    return Response.json(
      { error: "The address was removed by anonymization." },
      { status: 409 },
    );
  try {
    await sendConfirmation(withdrawal);
  } catch (error) {
    console.error("[admin] withdrawal confirmation failed", {
      id: withdrawal.id,
      error: error instanceof Error ? error.name : "Unknown error",
    });
    return Response.json(
      { error: "The email could not be sent. Check the mail setup." },
      { status: 503 },
    );
  }
  await audit({
    action: "withdrawal.send_confirmation",
    targetType: "withdrawal",
    targetId: withdrawal.id,
  });
  return { ok: true };
});
