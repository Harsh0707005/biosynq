-- CreateTable
CREATE TABLE "RapidShypPickupSettings" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "addressName" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "email" TEXT,
    "addressLine1" TEXT NOT NULL,
    "addressLine2" TEXT,
    "pincode" TEXT NOT NULL,
    "gstin" TEXT,
    "pickupLocationName" TEXT,
    "registeredAt" TIMESTAMP(3),
    "lastError" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RapidShypPickupSettings_pkey" PRIMARY KEY ("id")
);
