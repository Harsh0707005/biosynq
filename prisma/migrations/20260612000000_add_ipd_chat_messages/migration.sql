-- CreateTable
CREATE TABLE "IpdChatMessage" (
    "id" TEXT NOT NULL,
    "ipdId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IpdChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IpdChatMessage_ipdId_createdAt_idx" ON "IpdChatMessage"("ipdId", "createdAt");

-- AddForeignKey
ALTER TABLE "IpdChatMessage" ADD CONSTRAINT "IpdChatMessage_ipdId_fkey" FOREIGN KEY ("ipdId") REFERENCES "IPD"("id") ON DELETE CASCADE ON UPDATE CASCADE;
