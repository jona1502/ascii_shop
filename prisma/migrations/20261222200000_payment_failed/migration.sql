-- Additive: older images ignore the column and see such an order as PENDING.
ALTER TABLE "Order" ADD COLUMN "paymentFailedAt" TIMESTAMP(3);
