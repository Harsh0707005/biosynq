-- AlterTable
ALTER TABLE "BloodReport" ADD COLUMN     "completedAt" TIMESTAMP(3),
ADD COLUMN     "processingStartedAt" TIMESTAMP(3),
ADD COLUMN     "sampleCollectedAt" TIMESTAMP(3);
