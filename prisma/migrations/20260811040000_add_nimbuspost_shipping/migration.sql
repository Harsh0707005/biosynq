-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "nimbuspostOrderId" TEXT,
ADD COLUMN     "nimbuspostShipment" JSONB,
ADD COLUMN     "nimbuspostBookingError" TEXT;

-- CreateTable
CREATE TABLE "NimbusPostBookingLog" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "requestBody" JSONB,
    "responseBody" JSONB,
    "httpStatus" INTEGER,
    "success" BOOLEAN NOT NULL,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NimbusPostBookingLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NimbusPostWarehouseSettings" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "warehouseId" TEXT,
    "warehouseName" TEXT,
    "lastError" TEXT,
    "selectedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NimbusPostWarehouseSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NimbusPostBookingLog_orderId_idx" ON "NimbusPostBookingLog"("orderId");

-- CreateIndex
CREATE INDEX "NimbusPostBookingLog_createdAt_idx" ON "NimbusPostBookingLog"("createdAt");

-- AddForeignKey
ALTER TABLE "NimbusPostBookingLog" ADD CONSTRAINT "NimbusPostBookingLog_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
