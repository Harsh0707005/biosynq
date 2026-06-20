-- CreateTable
CREATE TABLE "PricingConfigOverride" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PricingConfigOverride_pkey" PRIMARY KEY ("id")
);
