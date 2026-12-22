import { getSession } from "./auth";
import { prisma } from "./db";
import { downloadStatuses } from "./order-status";

/**
 * Which of these scenes the signed-in customer can already download. Empty for
 * guests and unverified addresses, so nobody can probe foreign purchases.
 */
export async function getOwnedScenes(scenes: string[]): Promise<Set<string>> {
  const session = await getSession();
  if (!session?.user.emailVerified || !scenes.length) return new Set();
  const items = await prisma.orderItem.findMany({
    where: {
      scene: { in: scenes },
      order: {
        userId: session.user.id,
        status: { in: [...downloadStatuses] },
      },
    },
    select: { scene: true },
  });
  return new Set(items.map((item) => item.scene));
}
