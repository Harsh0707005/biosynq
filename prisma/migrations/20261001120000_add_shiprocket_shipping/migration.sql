-- Shiprocket as a third courier option alongside RapidShyp and NimbusPost.
ALTER TABLE "Order" ADD COLUMN "shiprocketOrderId" TEXT;
ALTER TABLE "Order" ADD COLUMN "shiprocketShipment" JSONB;
ALTER TABLE "Order" ADD COLUMN "shiprocketBookingError" TEXT;

CREATE INDEX "Order_shiprocketOrderId_idx" ON "Order"("shiprocketOrderId");

CREATE TABLE "ShiprocketBookingLog" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "requestBody" JSONB,
    "responseBody" JSONB,
    "httpStatus" INTEGER,
    "success" BOOLEAN NOT NULL,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShiprocketBookingLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ShiprocketBookingLog_orderId_idx" ON "ShiprocketBookingLog"("orderId");
CREATE INDEX "ShiprocketBookingLog_createdAt_idx" ON "ShiprocketBookingLog"("createdAt");

ALTER TABLE "ShiprocketBookingLog" ADD CONSTRAINT "ShiprocketBookingLog_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ShiprocketPickupSettings" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "pickupLocationName" TEXT,
    "pickupLocationId" TEXT,
    "pincode" TEXT,
    "city" TEXT,
    "state" TEXT,
    "selectedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShiprocketPickupSettings_pkey" PRIMARY KEY ("id")
);
