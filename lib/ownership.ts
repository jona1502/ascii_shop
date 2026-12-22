import { getSession } from "./auth";
import { prisma } from "./db";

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
      // The statuses with download access, as in lib/r2.ts.
      order: { userId: session.user.id, status: "PAID" },
    },
    select: { scene: true },
  });
  return new Set(items.map((item) => item.scene));
}
