-- CreateTable
CREATE TABLE "IPDChangeLog" (
    "id" TEXT NOT NULL,
    "ipdId" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "diff" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IPDChangeLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IPDChangeLog_ipdId_createdAt_idx" ON "IPDChangeLog"("ipdId", "createdAt");

-- AddForeignKey
ALTER TABLE "IPDChangeLog" ADD CONSTRAINT "IPDChangeLog_ipdId_fkey" FOREIGN KEY ("ipdId") REFERENCES "IPD"("id") ON DELETE CASCADE ON UPDATE CASCADE;
