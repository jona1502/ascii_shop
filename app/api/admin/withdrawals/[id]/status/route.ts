import { adminRoute } from "@/lib/admin-action";
import { prisma } from "@/lib/db";
import { resolveWithdrawal } from "@/lib/withdrawal-admin";

/**
 * Marks a declaration handled or open again. Body: { handled: boolean }. It
 * changes nothing about the order; refunds stay with the refund action.
 */
export const POST = adminRoute(async ({ params, body, audit }) => {
  const withdrawal = await resolveWithdrawal(params.id);
  if (withdrawal instanceof Response) return withdrawal;
  const { handled } = body;
  if (typeof handled !== "boolean")
    return Response.json(
      { error: "handled must be true or false." },
      { status: 400 },
    );

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.withdrawal.updateMany({
      where: {
        id: withdrawal.id,
        handledAt: handled ? null : { not: null },
      },
      data: { handledAt: handled ? new Date() : null },
    });
    if (!count) return;
    await audit(
      {
        action: handled ? "withdrawal.handle" : "withdrawal.reopen",
        targetType: "withdrawal",
        targetId: withdrawal.id,
        after: { handled },
      },
      tx,
    );
  });
  return { ok: true };
});
