-- AlterTable
ALTER TABLE "Order" ADD COLUMN "metaPurchaseSentAt" TIMESTAMP(3),
ADD COLUMN "fbp" TEXT,
ADD COLUMN "fbc" TEXT,
ADD COLUMN "thankYouViewedAt" TIMESTAMP(3);

-- Orders paid before this shipped were already counted by Meta's old URL rule or never will be; mark them
-- reported so no historical order is ever sent as a new Purchase.
UPDATE "Order" SET "metaPurchaseSentAt" = NOW(), "thankYouViewedAt" = COALESCE("thankYouViewedAt", NOW())
WHERE status NOT IN ('pending', 'failed', 'created', 'expired');
