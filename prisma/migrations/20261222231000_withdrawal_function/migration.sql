-- CreateTable
CREATE TABLE "Withdrawal" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "orderKey" TEXT NOT NULL,
    "items" TEXT NOT NULL DEFAULT '',
    "confirmationSentAt" TIMESTAMP(3),
    "handledAt" TIMESTAMP(3),

    CONSTRAINT "Withdrawal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Withdrawal_createdAt_idx" ON "Withdrawal"("createdAt");

-- CreateIndex
CREATE INDEX "Withdrawal_orderKey_idx" ON "Withdrawal"("orderKey");

-- CreateIndex
CREATE INDEX "Withdrawal_handledAt_createdAt_idx" ON "Withdrawal"("handledAt", "createdAt");
