-- AlterTable
ALTER TABLE "IPD" ADD COLUMN "cycleNumber" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "Recalibration" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "cycleNumber" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "responses" JSONB NOT NULL DEFAULT '{}',
    "context" JSONB,
    "ipdId" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Recalibration_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Recalibration_status_idx" ON "Recalibration"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Recalibration_userId_cycleNumber_key" ON "Recalibration"("userId", "cycleNumber");

-- AddForeignKey
ALTER TABLE "Recalibration" ADD CONSTRAINT "Recalibration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
