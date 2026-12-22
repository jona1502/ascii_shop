-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "disputeId" TEXT,
ADD COLUMN     "disputeLostAmount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "disputeState" TEXT;
