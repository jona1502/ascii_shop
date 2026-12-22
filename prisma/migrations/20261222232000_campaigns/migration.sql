-- AlterTable
ALTER TABLE "PageView" ADD COLUMN     "channel" TEXT;

-- CreateTable
CREATE TABLE "CampaignPurchase" (
    "day" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "test" BOOLEAN NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CampaignPurchase_pkey" PRIMARY KEY ("day","channel","test")
);
