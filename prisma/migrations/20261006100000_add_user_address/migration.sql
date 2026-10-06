-- Address collected on the plan page before payment, reused for blood collection and delivery.
ALTER TABLE "User" ADD COLUMN "addressLine" TEXT;
ALTER TABLE "User" ADD COLUMN "addressCity" TEXT;
ALTER TABLE "User" ADD COLUMN "addressState" TEXT;
ALTER TABLE "User" ADD COLUMN "addressPincode" TEXT;
