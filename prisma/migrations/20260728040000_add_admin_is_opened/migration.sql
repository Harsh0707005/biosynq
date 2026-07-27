-- Admin unread sidebar badges: track whether an admin has opened/viewed each entity.
-- Existing rows are marked opened so historical inventory does not inflate badges.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "isOpened" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Consultation" ADD COLUMN "isOpened" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "BloodReport" ADD COLUMN "isOpened" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "WaitlistUser" ADD COLUMN "isOpened" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "IPD" ADD COLUMN "isOpened" BOOLEAN NOT NULL DEFAULT false;

-- Backfill: treat pre-existing records as already reviewed
UPDATE "User" SET "isOpened" = true;
UPDATE "Consultation" SET "isOpened" = true;
UPDATE "BloodReport" SET "isOpened" = true;
UPDATE "WaitlistUser" SET "isOpened" = true;
UPDATE "IPD" SET "isOpened" = true;

-- CreateIndex
CREATE INDEX "User_isOpened_idx" ON "User"("isOpened");

-- CreateIndex
CREATE INDEX "Consultation_isOpened_idx" ON "Consultation"("isOpened");

-- CreateIndex
CREATE INDEX "BloodReport_isOpened_idx" ON "BloodReport"("isOpened");

-- CreateIndex
CREATE INDEX "WaitlistUser_isOpened_idx" ON "WaitlistUser"("isOpened");

-- CreateIndex
CREATE INDEX "IPD_isOpened_idx" ON "IPD"("isOpened");
