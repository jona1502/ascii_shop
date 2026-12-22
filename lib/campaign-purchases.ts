// Server only: counts purchases per campaign name. The count is deliberately
// not part of the order, so no customer is linked to a campaign.
import { campaignName } from "./campaign-rules";
import { prisma } from "./db";
import { berlinDay } from "./page-view-rules";
import { loadSettings } from "./settings";

/**
 * Adds one paid purchase, on the day its money arrived. Call it once per order.
 * Nothing is counted once the owner has switched counting off, also for
 * checkouts opened before. A failure is only logged: statistics must never
 * hold up an order.
 */
export async function countCampaignPurchase(
  channel: unknown,
  sessionId: string,
  now = new Date(),
) {
  const name = campaignName(channel);
  // Unreadable settings count as off.
  if (!name || !(await loadSettings()).campaignPurchases) return;
  const test = sessionId.startsWith("cs_test_");
  try {
    await prisma.$executeRaw`
      INSERT INTO "CampaignPurchase" ("day", "channel", "test", "count")
      VALUES (${berlinDay(now)}, ${name}, ${test}, 1)
      ON CONFLICT ("day", "channel", "test")
      DO UPDATE SET "count" = "CampaignPurchase"."count" + 1`;
  } catch (error) {
    console.error("[campaign] purchase not counted", {
      error: error instanceof Error ? error.name : "Unknown error",
    });
  }
}
