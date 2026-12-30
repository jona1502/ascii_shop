-- CreateTable
CREATE TABLE "PendingFile" (
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingFile_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "PendingFile_createdAt_idx" ON "PendingFile"("createdAt");
