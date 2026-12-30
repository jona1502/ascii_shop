-- CreateEnum
CREATE TYPE "CustomOrderStatus" AS ENUM ('DRAFT', 'IN_PROGRESS', 'PREVIEW', 'APPROVED', 'DELIVERED');

-- CreateEnum
CREATE TYPE "CustomAuthor" AS ENUM ('CUSTOMER', 'SHOP');

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "customOrderId" TEXT;

-- CreateTable
CREATE TABLE "CustomOrder" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT,
    "motif" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "screen" TEXT NOT NULL DEFAULT '',
    "priceCents" INTEGER NOT NULL,
    "status" "CustomOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "orderId" TEXT,
    "stripeSessionId" TEXT,
    "customerReadAt" TIMESTAMP(3),
    "shopReadAt" TIMESTAMP(3),
    "lastMessageAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),

    CONSTRAINT "CustomOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomMessage" (
    "id" TEXT NOT NULL,
    "customOrderId" TEXT NOT NULL,
    "author" "CustomAuthor" NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomAttachment" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CustomOrder_orderId_key" ON "CustomOrder"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "CustomOrder_stripeSessionId_key" ON "CustomOrder"("stripeSessionId");

-- CreateIndex
CREATE INDEX "CustomOrder_userId_idx" ON "CustomOrder"("userId");

-- CreateIndex
CREATE INDEX "CustomOrder_status_updatedAt_idx" ON "CustomOrder"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "CustomOrder_lastMessageAt_idx" ON "CustomOrder"("lastMessageAt");

-- CreateIndex
CREATE INDEX "CustomMessage_customOrderId_createdAt_idx" ON "CustomMessage"("customOrderId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CustomAttachment_key_key" ON "CustomAttachment"("key");

-- CreateIndex
CREATE INDEX "CustomAttachment_messageId_idx" ON "CustomAttachment"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "Product_customOrderId_key" ON "Product"("customOrderId");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_customOrderId_fkey" FOREIGN KEY ("customOrderId") REFERENCES "CustomOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomOrder" ADD CONSTRAINT "CustomOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomOrder" ADD CONSTRAINT "CustomOrder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomMessage" ADD CONSTRAINT "CustomMessage_customOrderId_fkey" FOREIGN KEY ("customOrderId") REFERENCES "CustomOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomAttachment" ADD CONSTRAINT "CustomAttachment_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "CustomMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand written, Prisma does not model checks: the private package of a custom
-- order is never for sale, not even after a rollback to an image that does not
-- know the column.
ALTER TABLE "Product" ADD CONSTRAINT "Product_custom_private_check" CHECK (
    "customOrderId" IS NULL OR ("status" IN ('DRAFT', 'ARCHIVED') AND NOT "featured")
);
