-- AlterTable
ALTER TABLE "User" ADD COLUMN     "remindersEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN     "reminderOptInAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN     "workoutTime" TEXT;

-- AlterTable
ALTER TABLE "SupplementLog" ADD COLUMN     "dateKey" TEXT;
ALTER TABLE "SupplementLog" ADD COLUMN     "medicineKey" TEXT;
ALTER TABLE "SupplementLog" ADD COLUMN     "skuCode" TEXT;
ALTER TABLE "SupplementLog" ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'taken';
ALTER TABLE "SupplementLog" ADD COLUMN     "slotId" TEXT;

-- CreateTable
CREATE TABLE "DailyAdherence" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dateKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "scheduledKeys" JSONB NOT NULL DEFAULT '[]',
    "missedKeys" JSONB NOT NULL DEFAULT '[]',
    "adherencePromptSentAt" TIMESTAMP(3),
    "finalizedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyAdherence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "User_remindersEnabled_day1StartDate_idx" ON "User"("remindersEnabled", "day1StartDate");

-- CreateIndex
CREATE INDEX "SupplementLog_userId_dateKey_idx" ON "SupplementLog"("userId", "dateKey");

-- CreateIndex
CREATE INDEX "SupplementLog_userId_medicineKey_dateKey_idx" ON "SupplementLog"("userId", "medicineKey", "dateKey");

-- CreateIndex
CREATE INDEX "DailyAdherence_status_dateKey_idx" ON "DailyAdherence"("status", "dateKey");

-- CreateIndex
CREATE UNIQUE INDEX "DailyAdherence_userId_dateKey_key" ON "DailyAdherence"("userId", "dateKey");

-- AddForeignKey
ALTER TABLE "DailyAdherence" ADD CONSTRAINT "DailyAdherence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
