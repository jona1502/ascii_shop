-- Only nullable columns, so that the previous image keeps working.
ALTER TABLE "Order" ADD COLUMN "discount" INTEGER,
ADD COLUMN "codeDiscount" INTEGER,
ADD COLUMN "discountCode" TEXT,
ADD COLUMN "discountPercent" INTEGER;

ALTER TABLE "OrderItem" ADD COLUMN "listPrice" INTEGER;
