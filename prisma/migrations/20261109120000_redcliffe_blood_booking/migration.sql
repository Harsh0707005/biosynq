-- AlterTable
ALTER TABLE "BloodReport" ADD COLUMN     "redcliffeBookingId" INTEGER,
ADD COLUMN     "redcliffeError" TEXT,
ADD COLUMN     "redcliffeLastEvent" JSONB,
ADD COLUMN     "redcliffeSlotId" INTEGER,
ADD COLUMN     "redcliffeStatus" TEXT,
ADD COLUMN     "redcliffeValues" JSONB;

-- CreateIndex
CREATE UNIQUE INDEX "BloodReport_redcliffeBookingId_key" ON "BloodReport"("redcliffeBookingId");

-- CreateIndex
CREATE INDEX "BloodReport_redcliffeBookingId_idx" ON "BloodReport"("redcliffeBookingId");

