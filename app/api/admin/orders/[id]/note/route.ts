import { adminRoute } from "@/lib/admin-action";
import { prisma } from "@/lib/db";
import { orderError, resolveOrder } from "@/lib/order-admin";
import { maxNoteLength, parseNote } from "@/lib/order-admin-rules";

/**
 * Saves the internal note. Body: { note: string }, empty clears it. The
 * audit entry holds the lengths only, never the text: the audit log is
 * append-only and a note can hold personal data.
 */
export const POST = adminRoute(async ({ request, body, audit }) => {
  const order = await resolveOrder(request);
  if (order instanceof Response) return order;
  const note = parseNote(body.note);
  if (!note.ok)
    return orderError(
      `The note must be text of at most ${maxNoteLength} characters.`,
      400,
    );

  await prisma.$transaction(async (tx) => {
    const before = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      select: { note: true },
    });
    await tx.order.update({
      where: { id: order.id },
      data: { note: note.value },
    });
    await audit(
      {
        action: "order.note",
        targetType: "order",
        targetId: order.id,
        before: { noteLength: before.note?.length ?? 0 },
        after: { noteLength: note.value?.length ?? 0 },
      },
      tx,
    );
  });
  return { ok: true, note: note.value };
});
