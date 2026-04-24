-- Create promo codes table
CREATE TABLE "PromoCode" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PromoCode_pkey" PRIMARY KEY ("id")
);

-- Add optional promo tracking fields to orders
ALTER TABLE "Order"
ADD COLUMN "promoCodeId" TEXT,
ADD COLUMN "promoCode" TEXT,
ADD COLUMN "originalAmount" DOUBLE PRECISION,
ADD COLUMN "discountAmount" DOUBLE PRECISION;

-- Constraints and indexes
CREATE UNIQUE INDEX "PromoCode_code_key" ON "PromoCode"("code");
CREATE INDEX "Order_promoCodeId_idx" ON "Order"("promoCodeId");

ALTER TABLE "Order"
ADD CONSTRAINT "Order_promoCodeId_fkey"
FOREIGN KEY ("promoCodeId") REFERENCES "PromoCode"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
