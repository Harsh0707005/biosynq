-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "deliveryDate" TIMESTAMP(3),
ADD COLUMN     "dispatchedAt" TIMESTAMP(3),
ADD COLUMN     "labelPrinted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "labelPrintedAt" TIMESTAMP(3),
ADD COLUMN     "trackingNumber" TEXT;
